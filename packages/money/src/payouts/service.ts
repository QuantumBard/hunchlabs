import { randomUUID } from 'node:crypto';

import type { AdvanceAvailabilityDto, AdvanceRequestDto, BatchStatementDto, PayoutDto, PlatformInvoiceDto, TaxWithholdingDto } from '@hunchlabs/contracts';
import type { $Enums, Prisma } from '@hunchlabs/database';
import { allocateMinor, applyBps, computeNetProceeds, payoutReleaseBlockers, planAdvanceRelease, selectAdvanceShares, tierAllowsAdvance } from '@hunchlabs/domain';

import { audit, type MoneyActor, systemActor } from '../audit.js';
import { feeScheduleFor } from '../config.js';
import type { MoneyContext } from '../context.js';
import { advisoryLock, inTx, lockRow, type MoneyTx } from '../db.js';
import { conflict, forbiddenMoney, MoneyError, notFound, semantic } from '../errors.js';
import { NO_DEDUCTIONS, reserveFundingJournal, totalDeductions, trancheReleaseJournals, type TrancheDeductions } from '../ledger/journals.js';
import { postJournal, postJournals } from '../ledger/posting.js';
import { payoutAccountChangeHoldUntil } from '../maintenance/mfa-hold.js';
import { appendOutbox } from '../outbox.js';
import { ProviderError } from '../provider/port.js';
import { lockBatch, transitionBatch, transitionPayout } from '../shared.js';
import { addBusinessDays, financialYearLabel, istPeriod } from '../util.js';

const COUNTED_FOR_RELEASE: $Enums.PreorderStatus[] = ['LOCKED', 'SHIPPED', 'DELIVERY_EXCEPTION', 'DELIVERED', 'COMPLETED'];
const HELD_TRANSFER: $Enums.TransferStatus[] = ['ON_HOLD', 'PARTIALLY_REVERSED'];
const TRANCHE_OF_TYPE: Record<$Enums.PayoutType, 'A' | 'B' | 'C'> = { PRODUCTION_ADVANCE: 'A', DISPATCH_RELEASE: 'B', HOLDBACK_RELEASE: 'C' };

export interface PayoutPlanLine {
  transferId: string;
  providerTransferId: string;
  preorderId: string;
  tranche: 'A' | 'B' | 'C';
  /** Held amount released by this line (before the fee sweep). */
  grossMinor: bigint;
  deductions: TrancheDeductions;
}

export interface PayoutPlan {
  lines: PayoutPlanLine[];
  grossMinor: bigint;
  commissionMinor: bigint;
  gstOnCommissionMinor: bigint;
  tcsMinor: bigint;
  tdsMinor: bigint;
  netMinor: bigint;
  /** Dispatch release: the batch-level fee computation (statement, platform invoice, TCS/TDS basis). */
  taxableValueMinor: bigint;
}

type TransferWithPreorder = Prisma.ProviderTransferGetPayload<{ include: { payment: { select: { preorderId: true; idempotencyKey: true; preorder: { select: { confirmedAt: true; status: true; riskStatus: true } } } } } }>;

async function heldTransfers(tx: MoneyTx, batchId: string, kinds: $Enums.TransferKind[], preorderStatuses: $Enums.PreorderStatus[]): Promise<TransferWithPreorder[]> {
  const rows = await tx.providerTransfer.findMany({
    where: {
      batchId,
      kind: { in: kinds },
      onHold: true,
      status: { in: HELD_TRANSFER },
      payment: { NOT: { idempotencyKey: { startsWith: 'late:' } }, preorder: { status: { in: preorderStatuses }, riskStatus: 'CLEAR' } },
    },
    include: { payment: { select: { preorderId: true, idempotencyKey: true, preorder: { select: { confirmedAt: true, status: true, riskStatus: true } } } } },
  });
  return rows.filter((t) => t.amountMinor > t.reversedMinor).sort((a, b) => {
    const at = a.payment.preorder?.confirmedAt?.getTime() ?? 0;
    const bt = b.payment.preorder?.confirmedAt?.getTime() ?? 0;
    return at - bt || a.id.localeCompare(b.id);
  });
}

const line = (t: TransferWithPreorder, tranche: 'A' | 'B' | 'C', deductions: TrancheDeductions = NO_DEDUCTIONS): PayoutPlanLine => ({
  transferId: t.id,
  providerTransferId: t.providerTransferId,
  preorderId: t.payment.preorderId as string,
  tranche,
  grossMinor: t.amountMinor - t.reversedMinor,
  deductions,
});

function totalsOf(lines: PayoutPlanLine[], taxableValueMinor = 0n): PayoutPlan {
  const sum = (pick: (l: PayoutPlanLine) => bigint) => lines.reduce((acc, l) => acc + pick(l), 0n);
  const grossMinor = sum((l) => l.grossMinor);
  const commissionMinor = sum((l) => l.deductions.successFeeMinor);
  const gstOnCommissionMinor = sum((l) => l.deductions.gstOnFeeMinor);
  const tcsMinor = sum((l) => l.deductions.tcsMinor);
  const tdsMinor = sum((l) => l.deductions.tdsMinor);
  return { lines, grossMinor, commissionMinor, gstOnCommissionMinor, tcsMinor, tdsMinor, netMinor: grossMinor - commissionMinor - gstOnCommissionMinor - tcsMinor - tdsMinor, taxableValueMinor };
}

/** Held ADVANCE shares of locked, risk-clear pre-orders, oldest pre-order first. */
async function advanceShares(tx: MoneyTx, batchId: string): Promise<Array<{ transfer: TransferWithPreorder; amountMinor: bigint }>> {
  const transfers = await heldTransfers(tx, batchId, ['ADVANCE'], ['LOCKED']);
  return transfers.map((transfer) => ({ transfer, amountMinor: transfer.amountMinor - transfer.reversedMinor })).filter((share) => share.amountMinor > 0n);
}

/**
 * Tranche A: whole on-hold ADVANCE transfers (Route releases whole transfers; never over-release),
 * largest first within the target (`selectAdvanceShares`). Re-planning with the planned total
 * picks the same transfers, so approval and release see the amounts the request was shown.
 */
export async function planAdvance(tx: MoneyTx, batchId: string, targetMinor: bigint): Promise<PayoutPlan> {
  const { selected } = selectAdvanceShares(await advanceShares(tx, batchId), targetMinor);
  return totalsOf(selected.map((share) => line(share.transfer, 'A')));
}

/**
 * Tranche B (§6.3 "Dispatch", §6.4 rule 5): every held MAIN transfer plus any ADVANCE transfer
 * not released at FUNDED. All fees and withholdings for the whole batch come out of B: computed
 * once on the batch's counted gross (goods + delivery, per GST rate) and allocated to the MAIN
 * transfers by largest remainder, so the per-transfer fee sweeps add up to the paisa.
 */
export async function planDispatchRelease(ctx: MoneyContext, tx: MoneyTx, batchId: string): Promise<PayoutPlan> {
  const batch = await tx.batch.findUniqueOrThrow({ where: { id: batchId }, include: { currentTerms: true } });
  const terms = batch.currentTerms;
  if (!terms) throw conflict('The batch has no terms.');
  const seller = await tx.sellerProfile.findUnique({ where: { organisationId: batch.organisationId }, select: { gstMode: true } });
  const main = await heldTransfers(tx, batchId, ['MAIN'], COUNTED_FOR_RELEASE);
  const advance = await heldTransfers(tx, batchId, ['ADVANCE'], COUNTED_FOR_RELEASE);
  const preorders = await tx.preorder.findMany({
    where: { batchId, status: { in: COUNTED_FOR_RELEASE }, riskStatus: 'CLEAR' },
    select: { id: true, deliveryFeeMinor: true, items: { select: { lineTotalMinor: true, gstRateBps: true } } },
  });
  const feeLines = preorders.flatMap((p) => [
    ...p.items.map((i) => ({ grossMinor: i.lineTotalMinor, gstRateBps: i.gstRateBps })),
    ...(p.deliveryFeeMinor > 0n ? [{ grossMinor: p.deliveryFeeMinor, gstRateBps: p.items[0]?.gstRateBps ?? 0 }] : []),
  ]);
  const proceeds = computeNetProceeds({ lines: feeLines, gstMode: seller?.gstMode ?? 'REGULAR', schedule: feeScheduleFor(ctx.config, terms.commissionBps) });
  const lines: PayoutPlanLine[] = [];
  if (main.length > 0) {
    const weights = main.map((t) => t.amountMinor - t.reversedMinor);
    const alloc = (total: bigint) => (weights.some((w) => w > 0n) ? allocateMinor(total, weights) : weights.map(() => 0n));
    const fee = alloc(proceeds.successFeeMinor);
    const gst = alloc(proceeds.gstOnFeeMinor);
    const tcs = alloc(proceeds.tcsMinor);
    const tds = alloc(proceeds.tdsMinor);
    main.forEach((t, i) => {
      const deductions = { successFeeMinor: fee[i] ?? 0n, gstOnFeeMinor: gst[i] ?? 0n, tcsMinor: tcs[i] ?? 0n, tdsMinor: tds[i] ?? 0n };
      if (totalDeductions(deductions) > (weights[i] ?? 0n)) throw new MoneyError('PAYOUT_BLOCKED', 409, 'Fees exceed the dispatch tranche of a pre-order.', { transferId: t.id });
      lines.push(line(t, 'B', deductions));
    });
  } else if (proceeds.totalDeductionsMinor > 0n) {
    throw new MoneyError('PAYOUT_BLOCKED', 409, 'No dispatch tranche is held to take the fees from.');
  }
  for (const t of advance) lines.push(line(t, 'A'));
  return totalsOf(lines, proceeds.taxableValueMinor);
}

/** Tranche C: held HOLDBACK transfers of delivered/completed pre-orders. */
export async function planHoldbackRelease(tx: MoneyTx, batchId: string): Promise<PayoutPlan> {
  const transfers = await heldTransfers(tx, batchId, ['HOLDBACK'], ['DELIVERED', 'COMPLETED']);
  return totalsOf(transfers.map((t) => line(t, 'C')));
}

async function planFor(ctx: MoneyContext, tx: MoneyTx, payout: { type: $Enums.PayoutType; batchId: string; grossMinor: bigint }, targetMinor?: bigint): Promise<PayoutPlan> {
  switch (payout.type) {
    case 'PRODUCTION_ADVANCE':
      return planAdvance(tx, payout.batchId, targetMinor ?? payout.grossMinor);
    case 'DISPATCH_RELEASE':
      return planDispatchRelease(ctx, tx, payout.batchId);
    case 'HOLDBACK_RELEASE':
      return planHoldbackRelease(tx, payout.batchId);
    default:
      throw new Error('Unknown payout type');
  }
}

const amountsOf = (plan: PayoutPlan) => ({
  grossMinor: plan.grossMinor,
  commissionMinor: plan.commissionMinor,
  gstOnCommissionMinor: plan.gstOnCommissionMinor,
  tcsMinor: plan.tcsMinor,
  tdsMinor: plan.tdsMinor,
  adjustmentsMinor: 0n,
  netMinor: plan.netMinor,
});

async function payoutAccounts(tx: MoneyTx, ctx: MoneyContext, organisationId: string): Promise<{ payoutAccountId: string | null; linkedAccountId: string | null }> {
  const linked = await tx.providerLinkedAccount.findFirst({ where: { organisationId, provider: ctx.provider.name }, orderBy: [{ activatedAt: 'desc' }, { createdAt: 'desc' }] });
  const account = linked
    ? await tx.payoutAccount.findUnique({ where: { id: linked.payoutAccountId }, select: { id: true } })
    : await tx.payoutAccount.findFirst({ where: { organisationId, isPrimary: true }, select: { id: true } });
  return { payoutAccountId: account?.id ?? null, linkedAccountId: linked?.id ?? null };
}

/** System-created B/C payouts await Finance approval (no human requester). Idempotent per batch and type. */
export async function scheduleSystemPayout(ctx: MoneyContext, tx: MoneyTx, batchId: string, type: 'DISPATCH_RELEASE' | 'HOLDBACK_RELEASE'): Promise<string | null> {
  const active = await tx.payout.findFirst({ where: { batchId, type, status: { notIn: ['CANCELLED', 'FAILED'] } }, select: { id: true } });
  if (active) return active.id;
  const plan = await planFor(ctx, tx, { type, batchId, grossMinor: 0n });
  if (plan.lines.length === 0) return null;
  const batch = await tx.batch.findUniqueOrThrow({ where: { id: batchId }, select: { organisationId: true } });
  const accounts = await payoutAccounts(tx, ctx, batch.organisationId);
  const payout = await tx.payout.create({
    data: {
      organisationId: batch.organisationId,
      batchId,
      type,
      ...accounts,
      ...amountsOf(plan),
      status: 'AWAITING_APPROVAL',
      idempotencyKey: `${type === 'DISPATCH_RELEASE' ? 'dispatch' : 'holdback'}-release:${batchId}:${randomUUID()}`,
    },
  });
  await audit(tx, systemActor(`payout-schedule:${batchId}`), {
    organisationId: batch.organisationId,
    action: 'payout.scheduled',
    resourceType: 'Payout',
    resourceId: payout.id,
    metadata: { type, grossMinor: Number(plan.grossMinor), netMinor: Number(plan.netMinor), transfers: plan.lines.length },
  });
  return payout.id;
}

// ---------------------------------------------------------------- Tranche A request → verify → approve

export interface AdvanceRequestInput {
  supplierName: string;
  supplierGstin: string;
  poAmountMinor: bigint;
  requestedAmountMinor: bigint;
  poAssetIds: string[];
  expectedSupplyDate: Date;
}

/** `POST /batches/:batchId/advance-requests` (seller OWNER, step-up): Tranche A against a supplier PO (D-4). */
export async function requestAdvance(ctx: MoneyContext, actor: MoneyActor & { userId: string }, organisationId: string, batchId: string, input: AdvanceRequestInput): Promise<string> {
  return inTx(ctx.db, async (tx) => {
    const batch = await lockBatch(tx, batchId);
    if (batch.organisationId !== organisationId) throw notFound('Batch');
    if (batch.status !== 'FUNDED') throw conflict('A production advance can only be requested while the batch is FUNDED.', { status: batch.status });
    const terms = batch.currentTerms;
    const seller = await tx.sellerProfile.findUniqueOrThrow({ where: { organisationId }, select: { tier: true, maxAdvanceBpsOverride: true } });
    if (terms.advanceBps <= 0) throw semantic('These batch terms have no production advance.');
    if (!tierAllowsAdvance(seller.tier, terms.advanceBps, ctx.config.releaseConfig) && !(seller.maxAdvanceBpsOverride && terms.advanceBps <= seller.maxAdvanceBpsOverride)) {
      throw new MoneyError('PAYOUT_BLOCKED', 409, 'This seller tier cannot take that advance.');
    }
    if (input.requestedAmountMinor > input.poAmountMinor) throw semantic('Requested amount cannot exceed the PO amount.');
    const existing = await tx.payout.findFirst({ where: { batchId, type: 'PRODUCTION_ADVANCE', status: { notIn: ['CANCELLED', 'FAILED'] } } });
    if (existing) throw conflict('An advance request already exists for this batch.', { payoutId: existing.id });
    // §6.4 rule 1: whole shares (advanceBps of each counted payment) up to min(requested, shares, PO).
    const shares = await advanceShares(tx, batchId);
    const { capMinor: cap, targetMinor: target } = planAdvanceRelease({ shares, requestedMinor: input.requestedAmountMinor, supplierPoAmountMinor: input.poAmountMinor });
    const plan = await planAdvance(tx, batchId, target);
    if (plan.grossMinor <= 0n) {
      if (shares.length === 0) throw semantic('No advance can be released for this batch yet.');
      const smallest = shares.reduce((min, share) => (share.amountMinor < min ? share.amountMinor : min), shares[0]!.amountMinor);
      throw semantic('An advance is released one whole pre-order share at a time, and this amount is below the smallest share.', {
        field: 'requestedAmountMinor',
        smallestShareMinor: Number(smallest),
      });
    }
    const accounts = await payoutAccounts(tx, ctx, organisationId);
    const payout = await tx.payout.create({
      data: {
        organisationId,
        batchId,
        type: 'PRODUCTION_ADVANCE',
        ...accounts,
        evidenceAssetIds: input.poAssetIds,
        supplierName: input.supplierName,
        supplierGstin: input.supplierGstin,
        supplierPoAmountMinor: input.poAmountMinor,
        ...amountsOf(plan),
        status: 'SCHEDULED',
        requestedById: actor.userId,
        idempotencyKey: `advance:${batchId}:${randomUUID()}`,
      },
    });
    await audit(tx, actor, {
      organisationId,
      action: 'payout.advance_requested',
      resourceType: 'Payout',
      resourceId: payout.id,
      metadata: {
        requestedAmountMinor: Number(input.requestedAmountMinor),
        capMinor: Number(cap),
        grossMinor: Number(plan.grossMinor),
        expectedSupplyDate: input.expectedSupplyDate.toISOString(),
      },
    });
    return payout.id;
  });
}

/** Finance verifies the supplier PO (verifier ≠ requester, enforced in SQL too): SCHEDULED → AWAITING_APPROVAL. */
export async function verifyAdvancePo(ctx: MoneyContext, actor: MoneyActor & { userId: string }, payoutId: string, note?: string): Promise<void> {
  await inTx(ctx.db, async (tx) => {
    if (!(await lockRow(tx, 'payouts', payoutId))) throw notFound('Payout');
    const payout = await tx.payout.findUniqueOrThrow({ where: { id: payoutId } });
    if (payout.type !== 'PRODUCTION_ADVANCE') throw conflict('Only advance requests have a supplier PO.');
    if (payout.requestedById === actor.userId) throw forbiddenMoney('MAKER_CHECKER_VIOLATION', 'The requester cannot verify their own PO.');
    await transitionPayout(tx, payout, 'AWAITING_APPROVAL', { poVerifiedById: actor.userId, poVerifiedAt: ctx.now() });
    await audit(tx, actor, { organisationId: payout.organisationId, action: 'payout.po_verified', resourceType: 'Payout', resourceId: payoutId, ...(note ? { reason: note } : {}) });
  });
}

export async function rejectPayout(ctx: MoneyContext, actor: MoneyActor, payoutId: string, reason: string): Promise<void> {
  await inTx(ctx.db, async (tx) => {
    if (!(await lockRow(tx, 'payouts', payoutId))) throw notFound('Payout');
    const payout = await tx.payout.findUniqueOrThrow({ where: { id: payoutId } });
    await transitionPayout(tx, payout, 'CANCELLED', { failureReason: reason.slice(0, 500) });
    await audit(tx, actor, { organisationId: payout.organisationId, action: 'payout.rejected', resourceType: 'Payout', resourceId: payoutId, reason });
  });
}

/**
 * `POST /admin/payouts/:id/approve` (FINANCE, step-up): maker-checker (approver ≠ requester and ≠
 * PO verifier). Amounts are refreshed from the held transfers first; the approver must confirm
 * the exact net, so a change since review is never approved blind.
 */
export async function approvePayout(ctx: MoneyContext, actor: MoneyActor & { userId: string }, payoutId: string, input: { confirmNetMinor: bigint; note?: string }): Promise<void> {
  await inTx(ctx.db, async (tx) => {
    if (!(await lockRow(tx, 'payouts', payoutId))) throw notFound('Payout');
    const payout = await tx.payout.findUniqueOrThrow({ where: { id: payoutId } });
    if (payout.status !== 'AWAITING_APPROVAL') throw conflict('This payout is not awaiting approval.', { status: payout.status });
    if (payout.requestedById === actor.userId || payout.poVerifiedById === actor.userId) {
      throw forbiddenMoney('MAKER_CHECKER_VIOLATION', 'A different Finance member must approve this payout.');
    }
    const plan = await planFor(ctx, tx, payout);
    if (plan.lines.length === 0) throw conflict('Nothing is held for this payout any more.');
    if (plan.netMinor !== payout.netMinor || plan.grossMinor !== payout.grossMinor) {
      await tx.payout.update({ where: { id: payoutId }, data: amountsOf(plan) });
    }
    if (input.confirmNetMinor !== plan.netMinor) {
      throw conflict('The payout amount changed. Review it and confirm the new net amount.', { netMinor: Number(plan.netMinor) });
    }
    await transitionPayout(tx, payout, 'APPROVED', { approvedById: actor.userId, approvedAt: ctx.now(), failureReason: null });
    await audit(tx, actor, {
      organisationId: payout.organisationId,
      action: 'payout.approved',
      resourceType: 'Payout',
      resourceId: payoutId,
      metadata: { netMinor: Number(plan.netMinor), type: payout.type },
      ...(input.note ? { reason: input.note } : {}),
    });
  });
}

// ---------------------------------------------------------------- release execution (worker)

async function releaseBlockers(ctx: MoneyContext, tx: MoneyTx, payout: Prisma.PayoutGetPayload<object>): Promise<string[]> {
  const batch = await tx.batch.findUniqueOrThrow({ where: { id: payout.batchId }, include: { currentTerms: { select: { advanceBps: true } } } });
  const seller = await tx.sellerProfile.findUnique({ where: { organisationId: payout.organisationId }, select: { tier: true, riskHold: true } });
  const account = payout.payoutAccountId ? await tx.payoutAccount.findUnique({ where: { id: payout.payoutAccountId } }) : null;
  const linked = payout.linkedAccountId ? await tx.providerLinkedAccount.findUnique({ where: { id: payout.linkedAccountId } }) : null;
  const now = ctx.now();
  const mfaHold = await payoutAccountChangeHoldUntil(tx, payout.organisationId, now);
  const coolingOff = [account?.coolingOffUntil ?? null, mfaHold].filter((d): d is Date => Boolean(d)).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
  const blockers: string[] = payoutReleaseBlockers({
    payoutType: payout.type,
    batchStatus: batch.status,
    advanceBps: batch.currentTerms?.advanceBps ?? 0,
    sellerTier: seller?.tier ?? 'NEW',
    supplierPoVerified: payout.poVerifiedAt !== null,
    requestedById: payout.requestedById,
    approvedById: payout.approvedById,
    payoutAccountStatus: account?.status ?? null,
    payoutAccountCoolingOffUntil: coolingOff,
    linkedAccountStatus: linked?.status ?? null,
    sellerRiskHold: seller?.riskHold ?? false,
    batchRiskHold: batch.riskHold,
    now,
    config: ctx.config.releaseConfig,
  });
  return blockers;
}

export type ReleaseOutcome = 'RELEASED' | 'BLOCKED' | 'FAILED' | 'SKIPPED';

const PLAN_ACTION = 'payout.release_started';

function serialisePlan(plan: PayoutPlan): Record<string, unknown> {
  return {
    taxableValueMinor: plan.taxableValueMinor.toString(),
    lines: plan.lines.map((l) => ({
      transferId: l.transferId,
      providerTransferId: l.providerTransferId,
      preorderId: l.preorderId,
      tranche: l.tranche,
      grossMinor: l.grossMinor.toString(),
      fee: l.deductions.successFeeMinor.toString(),
      gst: l.deductions.gstOnFeeMinor.toString(),
      tcs: l.deductions.tcsMinor.toString(),
      tds: l.deductions.tdsMinor.toString(),
    })),
  };
}

async function storedPlan(tx: MoneyTx, payoutId: string): Promise<PayoutPlan | null> {
  const row = await tx.auditLog.findFirst({ where: { resourceType: 'Payout', resourceId: payoutId, action: PLAN_ACTION }, orderBy: { createdAt: 'asc' } });
  const raw = (row?.metadata as { plan?: { taxableValueMinor: string; lines: Array<Record<string, string>> } } | null)?.plan;
  if (!raw) return null;
  const lines: PayoutPlanLine[] = raw.lines.map((l) => ({
    transferId: String(l.transferId),
    providerTransferId: String(l.providerTransferId),
    preorderId: String(l.preorderId),
    tranche: l.tranche as 'A' | 'B' | 'C',
    grossMinor: BigInt(String(l.grossMinor)),
    deductions: { successFeeMinor: BigInt(String(l.fee)), gstOnFeeMinor: BigInt(String(l.gst)), tcsMinor: BigInt(String(l.tcs)), tdsMinor: BigInt(String(l.tds)) },
  }));
  return totalsOf(lines, BigInt(raw.taxableValueMinor));
}

/**
 * Executes an APPROVED (or retrying FAILED / interrupted RELEASING) payout. Each transfer is
 * released idempotently — provider state is read before every reversal, our row is updated and
 * the journals posted right after each provider call — so a crash or retry never double-moves
 * money. The payout never releases more than was approved.
 */
export async function releasePayout(ctx: MoneyContext, payoutId: string, requestId = `payout-release:${payoutId}`): Promise<ReleaseOutcome> {
  const prepared = await inTx(ctx.db, async (tx) => {
    if (!(await lockRow(tx, 'payouts', payoutId))) return null;
    const payout = await tx.payout.findUniqueOrThrow({ where: { id: payoutId } });
    if (!['APPROVED', 'FAILED', 'RELEASING'].includes(payout.status)) return null;
    const blockers = await releaseBlockers(ctx, tx, payout);
    if (blockers.length > 0) {
      const reason = `BLOCKED: ${blockers.join(',')}`;
      if (payout.failureReason !== reason) {
        await tx.payout.update({ where: { id: payoutId }, data: { failureReason: reason } });
        await audit(tx, systemActor(requestId), { organisationId: payout.organisationId, action: 'payout.release_blocked', resourceType: 'Payout', resourceId: payoutId, metadata: { blockers } });
      }
      return 'BLOCKED' as const;
    }
    const stored = await storedPlan(tx, payoutId);
    if (stored) {
      if (payout.status !== 'RELEASING') await transitionPayout(tx, payout, 'RELEASING', { failureReason: null });
      return { payout, plan: stored };
    }
    const plan = await planFor(ctx, tx, payout);
    if (plan.netMinor > payout.netMinor || plan.grossMinor > payout.grossMinor) {
      const reason = 'BLOCKED: AMOUNT_ABOVE_APPROVAL';
      if (payout.failureReason !== reason) {
        await tx.payout.update({ where: { id: payoutId }, data: { failureReason: reason } });
        await audit(tx, systemActor(requestId), { organisationId: payout.organisationId, action: 'payout.release_blocked', resourceType: 'Payout', resourceId: payoutId, metadata: { planNetMinor: Number(plan.netMinor) } });
      }
      return 'BLOCKED' as const;
    }
    if (payout.status !== 'RELEASING') await transitionPayout(tx, payout, 'RELEASING', { failureReason: null });
    // The plan is frozen at the first RELEASING so retries replay exactly the same transfers and amounts.
    await audit(tx, systemActor(requestId), {
      organisationId: payout.organisationId,
      action: PLAN_ACTION,
      resourceType: 'Payout',
      resourceId: payoutId,
      metadata: { plan: serialisePlan(plan) },
    });
    return { payout, plan };
  });
  if (prepared === null) return 'SKIPPED';
  if (prepared === 'BLOCKED') return 'BLOCKED';
  const { payout, plan } = prepared;
  try {
    for (const planLine of plan.lines) await releaseLine(ctx, payout, planLine);
  } catch (error) {
    const message = error instanceof ProviderError ? `${error.code}: ${error.message}` : (error as Error).message;
    ctx.logger.warn('payout release failed', { payoutId, error: message });
    await inTx(ctx.db, async (tx) => {
      await lockRow(tx, 'payouts', payoutId);
      const fresh = await tx.payout.findUniqueOrThrow({ where: { id: payoutId } });
      if (fresh.status === 'RELEASING') await transitionPayout(tx, fresh, 'FAILED', { failureReason: message.slice(0, 500) });
      await audit(tx, systemActor(requestId), { organisationId: payout.organisationId, action: 'payout.release_failed', resourceType: 'Payout', resourceId: payoutId, reason: message });
    });
    return 'FAILED';
  }
  await completeRelease(ctx, payoutId, plan, requestId);
  return 'RELEASED';
}

async function releaseLine(ctx: MoneyContext, payout: { id: string; batchId: string; organisationId: string }, planLine: PayoutPlanLine): Promise<void> {
  const row = await ctx.db.providerTransfer.findUniqueOrThrow({ where: { id: planLine.transferId } });
  if (row.status === 'RELEASED' || row.status === 'SETTLED') return;
  const deductions = totalDeductions(planLine.deductions);
  const journals = trancheReleaseJournals({
    payoutId: payout.id,
    transferRef: row.id,
    grossMinor: planLine.grossMinor,
    deductions: planLine.deductions,
    batchId: payout.batchId,
    organisationId: payout.organisationId,
    preorderId: planLine.preorderId,
    occurredAt: ctx.now(),
    tranche: planLine.tranche,
  });
  if (deductions > 0n) {
    const sweepKey = `fee-sweep:${payout.id}:${row.id}`;
    const swept = await ctx.db.ledgerJournal.findUnique({ where: { idempotencyKey: sweepKey }, select: { id: true } });
    if (!swept) {
      const live = await ctx.provider.fetchTransfer(row.providerTransferId);
      const target = row.reversedMinor + deductions;
      let reversedMinor = live.amountReversedMinor;
      if (live.amountReversedMinor < target) {
        const after = await ctx.provider.reverseTransfer({ providerTransferId: row.providerTransferId, amountMinor: target - live.amountReversedMinor, idempotencyKey: sweepKey });
        reversedMinor = after.amountReversedMinor;
      }
      await inTx(ctx.db, async (tx) => {
        await tx.providerTransfer.update({ where: { id: row.id }, data: { reversedMinor, status: 'PARTIALLY_REVERSED' } });
        // Revenue recognised and the fee sweep posted together, so I-2 holds between steps.
        await postJournals(tx, journals.filter((j) => j.type === 'REVENUE_RECOGNISED' || j.type === 'REVERSAL'));
      });
    }
  }
  const released = await ctx.provider.releaseTransfer(row.providerTransferId);
  await inTx(ctx.db, async (tx) => {
    await tx.providerTransfer.update({
      where: { id: row.id },
      data: { onHold: false, status: released.status === 'settled' ? 'SETTLED' : 'RELEASED', releasedAt: ctx.now(), ...(released.settlementId ? { settlementId: released.settlementId } : {}) },
    });
    await postJournals(tx, journals.filter((j) => j.type === 'PAYOUT_RELEASED'));
  });
}

async function nextPlatformInvoiceNumber(tx: MoneyTx, issuedAt: Date): Promise<string> {
  const fy = financialYearLabel(issuedAt);
  const prefix = `HL/PI/${fy}/`;
  await advisoryLock(tx, `platform-invoice:${fy}`);
  const last = await tx.platformInvoice.findFirst({ where: { number: { startsWith: prefix } }, orderBy: { number: 'desc' }, select: { number: true } });
  const seq = last ? Number.parseInt(last.number.slice(prefix.length), 10) + 1 : 1;
  return `${prefix}${String(seq).padStart(6, '0')}`;
}

async function completeRelease(ctx: MoneyContext, payoutId: string, plan: PayoutPlan, requestId: string): Promise<void> {
  const now = ctx.now();
  await inTx(ctx.db, async (tx) => {
    const head = await tx.payout.findUniqueOrThrow({ where: { id: payoutId }, select: { batchId: true } });
    const batch = await lockBatch(tx, head.batchId);
    await lockRow(tx, 'payouts', payoutId);
    const payout = await tx.payout.findUniqueOrThrow({ where: { id: payoutId } });
    if (payout.status !== 'RELEASING') return;
    await transitionPayout(tx, payout, 'RELEASED', { ...amountsOf(plan), releasedAt: now, failureReason: null });
    const actor = systemActor(requestId);
    if (payout.type === 'PRODUCTION_ADVANCE') {
      await tx.payout.update({ where: { id: payoutId }, data: { spendProofDueAt: addBusinessDays(now, ctx.config.spendProofBusinessDays) } });
      const reserve = applyBps(batch.committedCapitalMinor, ctx.config.buyerProtectionReserveBps, 'HALF_UP');
      if (reserve > 0n) {
        await postJournal(tx, reserveFundingJournal({ batchId: batch.id, organisationId: batch.organisationId, payoutId, amountMinor: reserve, occurredAt: now }));
      }
    }
    if (payout.type === 'DISPATCH_RELEASE' && plan.commissionMinor + plan.gstOnCommissionMinor > 0n) {
      const number = await nextPlatformInvoiceNumber(tx, now);
      await tx.platformInvoice.create({
        data: {
          organisationId: payout.organisationId,
          batchId: payout.batchId,
          number,
          taxableMinor: plan.commissionMinor,
          gstMinor: plan.gstOnCommissionMinor,
          totalMinor: plan.commissionMinor + plan.gstOnCommissionMinor,
          issuedAt: now,
        },
      });
      const period = istPeriod(now);
      for (const [kind, amount, rateBps] of [
        ['TCS', plan.tcsMinor, ctx.config.tcsBps],
        ['TDS', plan.tdsMinor, ctx.config.tdsBps],
      ] as const) {
        if (amount <= 0n) continue;
        await tx.taxWithholding.upsert({
          where: { organisationId_period_kind: { organisationId: payout.organisationId, period, kind } },
          create: { organisationId: payout.organisationId, period, kind, baseMinor: plan.taxableValueMinor, rateBps, amountMinor: amount },
          update: { baseMinor: { increment: plan.taxableValueMinor }, amountMinor: { increment: amount } },
        });
      }
    }
    if (payout.type === 'HOLDBACK_RELEASE' && batch.status === 'DELIVERED') {
      await transitionBatch(tx, batch, 'SETTLED', { settledAt: now });
      await appendOutbox(tx, { eventType: 'batch.settled', aggregateId: batch.id, payload: { batchId: batch.id } });
    }
    await appendOutbox(tx, { eventType: 'payout.released', aggregateId: payoutId, payload: { batchId: payout.batchId, netMinor: Number(plan.netMinor > 0n ? plan.netMinor : 0n) } });
    await audit(tx, actor, {
      organisationId: payout.organisationId,
      action: 'payout.released',
      resourceType: 'Payout',
      resourceId: payoutId,
      metadata: { type: payout.type, grossMinor: Number(plan.grossMinor), netMinor: Number(plan.netMinor), transfers: plan.lines.length },
    });
  });
}

/** Worker sweep: APPROVED payouts, FAILED ones after a 15-minute pause, and RELEASING ones interrupted > 5 minutes ago. */
export async function sweepPayoutReleases(ctx: MoneyContext): Promise<Record<ReleaseOutcome, number>> {
  const now = ctx.now();
  const rows = await ctx.db.payout.findMany({
    where: {
      OR: [
        { status: 'APPROVED' },
        { status: 'FAILED', updatedAt: { lt: new Date(now.getTime() - 15 * 60_000) } },
        { status: 'RELEASING', updatedAt: { lt: new Date(now.getTime() - 5 * 60_000) } },
      ],
    },
    select: { id: true },
    take: 50,
  });
  const counts: Record<ReleaseOutcome, number> = { RELEASED: 0, BLOCKED: 0, FAILED: 0, SKIPPED: 0 };
  for (const row of rows) counts[await releasePayout(ctx, row.id)] += 1;
  return counts;
}

// ---------------------------------------------------------------- spend proof (D-4)

export async function submitSpendProof(
  ctx: MoneyContext,
  actor: MoneyActor & { userId: string },
  organisationId: string,
  payoutId: string,
  input: { receiptAssetIds: string[]; paidAmountMinor: bigint; paidAt: Date; bankReference?: string },
): Promise<void> {
  await inTx(ctx.db, async (tx) => {
    if (!(await lockRow(tx, 'payouts', payoutId))) throw notFound('Advance request');
    const payout = await tx.payout.findUniqueOrThrow({ where: { id: payoutId } });
    if (payout.organisationId !== organisationId || payout.type !== 'PRODUCTION_ADVANCE') throw notFound('Advance request');
    if (payout.status !== 'RELEASED') throw conflict('Spend proof is due after the advance is released.');
    if (payout.spendProofReceivedAt) throw conflict('Spend proof was already submitted.');
    await tx.payout.update({ where: { id: payoutId }, data: { spendProofAssetIds: input.receiptAssetIds, spendProofReceivedAt: ctx.now() } });
    const hold = await tx.auditLog.findFirst({ where: { resourceType: 'Batch', resourceId: payout.batchId, action: { in: ['batch.risk_hold_set', 'batch.risk_hold_lifted'] } }, orderBy: { createdAt: 'desc' } });
    if (hold?.action === 'batch.risk_hold_set' && (hold.metadata as { cause?: string } | null)?.cause === 'SPEND_PROOF_OVERDUE') {
      await tx.batch.update({ where: { id: payout.batchId }, data: { riskHold: false } });
      await audit(tx, actor, { organisationId, action: 'batch.risk_hold_lifted', resourceType: 'Batch', resourceId: payout.batchId, reason: 'Spend proof received', metadata: { cause: 'SPEND_PROOF_RECEIVED' } });
    }
    await audit(tx, actor, {
      organisationId,
      action: 'payout.spend_proof_submitted',
      resourceType: 'Payout',
      resourceId: payoutId,
      metadata: { receiptAssetIds: input.receiptAssetIds, paidAmountMinor: Number(input.paidAmountMinor), paidAt: input.paidAt.toISOString(), bankReference: input.bankReference ?? null },
    });
  });
}

/** Spend proof overdue → Batch.riskHold (freezes Tranche B until proof arrives). */
export async function enforceSpendProofDeadlines(ctx: MoneyContext): Promise<number> {
  const now = ctx.now();
  const overdue = await ctx.db.payout.findMany({
    where: { type: 'PRODUCTION_ADVANCE', status: 'RELEASED', spendProofReceivedAt: null, spendProofDueAt: { lt: now }, batch: { riskHold: false } },
    select: { id: true, batchId: true, organisationId: true, spendProofDueAt: true },
  });
  for (const payout of overdue) {
    await inTx(ctx.db, async (tx) => {
      await tx.batch.update({ where: { id: payout.batchId }, data: { riskHold: true } });
      await audit(tx, systemActor(`spend-proof:${payout.id}`), {
        organisationId: payout.organisationId,
        action: 'batch.risk_hold_set',
        resourceType: 'Batch',
        resourceId: payout.batchId,
        reason: 'Supplier spend proof overdue',
        metadata: { cause: 'SPEND_PROOF_OVERDUE', payoutId: payout.id, dueAt: payout.spendProofDueAt?.toISOString() ?? null },
      });
    });
  }
  return overdue.length;
}

// ---------------------------------------------------------------- views

export function payoutDto(p: Prisma.PayoutGetPayload<object>): PayoutDto {
  return {
    id: p.id,
    organisationId: p.organisationId,
    batchId: p.batchId,
    type: p.type,
    grossMinor: Number(p.grossMinor),
    commissionMinor: Number(p.commissionMinor),
    gstOnCommissionMinor: Number(p.gstOnCommissionMinor),
    tcsMinor: Number(p.tcsMinor),
    tdsMinor: Number(p.tdsMinor),
    adjustmentsMinor: Number(p.adjustmentsMinor),
    netMinor: Number(p.netMinor),
    status: p.status,
    scheduledFor: null,
    requestedById: p.requestedById,
    approvedById: p.approvedById,
    approvedAt: p.approvedAt?.toISOString() ?? null,
    releasedAt: p.releasedAt?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
  };
}

export async function listPayouts(
  ctx: MoneyContext,
  query: { organisationId?: string; batchId?: string; status?: $Enums.PayoutStatus; limit: number; cursor?: string },
): Promise<{ items: PayoutDto[]; nextCursor: string | null }> {
  const rows = await ctx.db.payout.findMany({
    where: {
      ...(query.organisationId ? { organisationId: query.organisationId } : {}),
      ...(query.batchId ? { batchId: query.batchId } : {}),
      ...(query.status ? { status: query.status } : {}),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });
  const page = rows.slice(0, query.limit);
  return { items: page.map(payoutDto), nextCursor: rows.length > query.limit ? (page[page.length - 1]?.id ?? null) : null };
}

export async function getPayout(ctx: MoneyContext, payoutId: string, organisationId?: string): Promise<PayoutDto> {
  const payout = await ctx.db.payout.findUnique({ where: { id: payoutId } });
  if (!payout || (organisationId && payout.organisationId !== organisationId)) throw notFound('Payout');
  return payoutDto(payout);
}

function advanceStatus(p: Prisma.PayoutGetPayload<object>, now: Date): AdvanceRequestDto['status'] {
  switch (p.status) {
    case 'CANCELLED':
      return 'REJECTED';
    case 'SCHEDULED':
      return 'SUBMITTED';
    case 'AWAITING_APPROVAL':
      return 'VERIFYING';
    case 'APPROVED':
    case 'RELEASING':
    case 'FAILED':
      return 'APPROVED';
    case 'RELEASED':
      if (p.spendProofReceivedAt) return 'SPEND_PROOF_ACCEPTED';
      if (p.spendProofDueAt && p.spendProofDueAt.getTime() < now.getTime()) return 'SPEND_PROOF_OVERDUE';
      return 'SPEND_PROOF_DUE';
    default:
      return 'RELEASED';
  }
}

/** `GET /batches/:batchId/advance-availability` (`finance:read`): the whole shares a production advance can release now. */
export async function advanceAvailability(ctx: MoneyContext, organisationId: string, batchId: string): Promise<AdvanceAvailabilityDto> {
  const batch = await ctx.db.batch.findFirst({ where: { id: batchId, organisationId }, select: { currentTerms: { select: { advanceBps: true } } } });
  if (!batch) throw notFound('Batch');
  const shares = await advanceShares(ctx.db, batchId);
  return {
    advanceBps: batch.currentTerms?.advanceBps ?? 0,
    shareAmountsMinor: shares.map((share) => Number(share.amountMinor)),
    availableMinor: Number(shares.reduce((sum, share) => sum + share.amountMinor, 0n)),
  };
}

/** Tranche A requests of a batch (`GET /batches/:batchId/advance-requests`). */
export async function listAdvanceRequests(ctx: MoneyContext, organisationId: string, batchId: string): Promise<AdvanceRequestDto[]> {
  const rows = await ctx.db.payout.findMany({ where: { organisationId, batchId, type: 'PRODUCTION_ADVANCE' }, orderBy: { createdAt: 'desc' } });
  const requests = await ctx.db.auditLog.findMany({ where: { resourceType: 'Payout', resourceId: { in: rows.map((r) => r.id) }, action: 'payout.advance_requested' }, select: { resourceId: true, metadata: true } });
  const requested = new Map(requests.map((r) => [r.resourceId, Number((r.metadata as { requestedAmountMinor?: number } | null)?.requestedAmountMinor ?? 0)]));
  const now = ctx.now();
  return rows.map((p) => ({
    id: p.id,
    batchId: p.batchId,
    supplierName: p.supplierName ?? '',
    supplierGstin: p.supplierGstin ?? '',
    poAmountMinor: Number(p.supplierPoAmountMinor ?? 0n),
    requestedAmountMinor: requested.get(p.id) ?? Number(p.grossMinor),
    approvedAmountMinor: p.approvedAt ? Number(p.grossMinor) : null,
    releaseAmountMinor: Number(p.grossMinor),
    status: advanceStatus(p, now),
    payoutId: p.id,
    spendProofDueAt: p.spendProofDueAt?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
  }));
}

/** `GET /batches/:batchId/statement` (`finance:read`): capture, refunds, fees, withholdings, releases, still held. */
export async function batchStatement(ctx: MoneyContext, organisationId: string, batchId: string): Promise<BatchStatementDto> {
  const batch = await ctx.db.batch.findUnique({ where: { id: batchId }, include: { currentTerms: { select: { commissionBps: true } } } });
  if (!batch || batch.organisationId !== organisationId) throw notFound('Batch');
  const [captured, refunded, payouts, held] = await Promise.all([
    ctx.db.payment.aggregate({ where: { preorder: { batchId }, capturedAt: { not: null }, NOT: { idempotencyKey: { startsWith: 'late:' } } }, _sum: { amountMinor: true } }),
    ctx.db.refund.aggregate({ where: { batchId, status: { in: ['PROCESSED', 'PROCESSED_MANUALLY'] }, payment: { NOT: { idempotencyKey: { startsWith: 'late:' } } } }, _sum: { amountMinor: true } }),
    ctx.db.payout.findMany({ where: { batchId }, orderBy: { createdAt: 'asc' } }),
    ctx.db.providerTransfer.findMany({ where: { batchId, onHold: true, status: { in: HELD_TRANSFER } }, select: { amountMinor: true, reversedMinor: true } }),
  ]);
  const live = payouts.filter((p) => p.status !== 'CANCELLED' && p.status !== 'FAILED');
  const sum = (pick: (p: (typeof payouts)[number]) => bigint, rows = live) => rows.reduce((acc, p) => acc + pick(p), 0n);
  const gross = captured._sum.amountMinor ?? 0n;
  const refundedMinor = refunded._sum.amountMinor ?? 0n;
  return {
    batchId,
    grossCapturedMinor: Number(gross),
    refundedMinor: Number(refundedMinor),
    netGoodsMinor: Number(gross - refundedMinor),
    commissionBps: batch.currentTerms?.commissionBps ?? ctx.config.commissionBps,
    commissionMinor: Number(sum((p) => p.commissionMinor)),
    gstOnCommissionMinor: Number(sum((p) => p.gstOnCommissionMinor)),
    tcsMinor: Number(sum((p) => p.tcsMinor)),
    tdsMinor: Number(sum((p) => p.tdsMinor)),
    feeCreditAppliedMinor: 0,
    releasedMinor: Number(sum((p) => p.netMinor, payouts.filter((p) => p.status === 'RELEASED'))),
    onHoldMinor: Number(held.reduce((acc, t) => acc + (t.amountMinor - t.reversedMinor), 0n)),
    payouts: payouts.map(payoutDto),
    generatedAt: ctx.now().toISOString(),
  };
}

export async function listPlatformInvoices(ctx: MoneyContext, organisationId: string): Promise<PlatformInvoiceDto[]> {
  const rows = await ctx.db.platformInvoice.findMany({ where: { organisationId }, orderBy: { issuedAt: 'desc' }, take: 200 });
  return rows.map((i) => ({
    id: i.id,
    number: i.number,
    batchId: i.batchId,
    taxableMinor: Number(i.taxableMinor),
    gstMinor: Number(i.gstMinor),
    totalMinor: Number(i.totalMinor),
    issuedAt: i.issuedAt.toISOString(),
    pdfAvailable: i.pdfAssetId !== null,
  }));
}

export async function listTaxWithholdings(ctx: MoneyContext, organisationId: string): Promise<TaxWithholdingDto[]> {
  const rows = await ctx.db.taxWithholding.findMany({ where: { organisationId }, orderBy: [{ period: 'desc' }, { kind: 'asc' }] });
  return rows.map((w) => ({ id: w.id, period: w.period, kind: w.kind, baseMinor: Number(w.baseMinor), rateBps: w.rateBps, amountMinor: Number(w.amountMinor), filedRef: w.filedRef }));
}

import type { $Enums, Prisma } from '@hunchlabs/database';

import { audit, type MoneyActor } from '../audit.js';
import type { MoneyContext } from '../context.js';
import { inTx, lockRow, type MoneyTx } from '../db.js';
import { conflict, MoneyError, notFound, semantic } from '../errors.js';
import { refundJournal } from '../ledger/journals.js';
import { heldLiabilityForPreorder, postJournal } from '../ledger/posting.js';
import { appendOutbox } from '../outbox.js';
import { ProviderError, type ProviderRefund } from '../provider/port.js';
import {
  isCounted,
  releaseReservedUnits,
  transitionBatch,
  transitionPayment,
  transitionPreorder,
  transitionRefund,
  uncommitPreorderFromBatch,
} from '../shared.js';
import { addHours } from '../util.js';

export type RefundReason = $Enums.RefundReason;

/** Refunds against payments captured more than this long ago go to the manual queue (§6.7). */
export const PROVIDER_REFUND_MAX_AGE_DAYS = 180;
const CAPTURED_STATUSES: $Enums.PaymentStatus[] = ['CAPTURED', 'PARTIALLY_REFUNDED', 'DISPUTED'];
const TERMINAL_REFUND_STATUSES: $Enums.RefundStatus[] = ['PROCESSED', 'PROCESSED_MANUALLY'];

/** Late or duplicate captures are booked on their own Payment row (key prefix `late:`), never on the pre-order totals. */
export const isLatePayment = (payment: { idempotencyKey: string }): boolean => payment.idempotencyKey.startsWith('late:');

export interface CreateRefundInput {
  preorderId: string;
  reason: RefundReason;
  /** SYSTEM | BUYER | SELLER | ADMIN:<userId>. */
  initiatedBy: string;
  /** Defaults to everything still refundable on the payment. */
  amountMinor?: bigint;
  paymentId?: string;
  /** Defaults to `refund:<preorderId>:<reason>` (fan-out idempotency, §6.7). */
  idempotencyKey?: string;
}

/**
 * Creates a PENDING refund inside the caller's transaction (idempotent on the key). The provider
 * call happens later in {@link executeRefund}, so the refund decision commits atomically with the
 * state change that caused it (batch FAILED, buyer cancel, void…).
 */
export async function createRefundInTx(
  tx: MoneyTx,
  input: CreateRefundInput,
): Promise<{ refundId: string; created: boolean; amountMinor: bigint } | null> {
  const idempotencyKey = (input.idempotencyKey ?? `refund:${input.preorderId}:${input.reason}`).slice(0, 128);
  const existing = await tx.refund.findUnique({ where: { idempotencyKey }, select: { id: true, amountMinor: true } });
  if (existing) return { refundId: existing.id, created: false, amountMinor: existing.amountMinor };

  const payment = input.paymentId
    ? await tx.payment.findUnique({ where: { id: input.paymentId } })
    : await tx.payment.findFirst({
        where: { preorderId: input.preorderId, purpose: 'PREORDER', status: { in: CAPTURED_STATUSES }, NOT: { idempotencyKey: { startsWith: 'late:' } } },
        orderBy: { capturedAt: 'asc' },
      });
  if (!payment || !payment.preorderId || !CAPTURED_STATUSES.includes(payment.status)) return null;

  const reserved = await tx.refund.aggregate({ where: { paymentId: payment.id }, _sum: { amountMinor: true } });
  const refundable = payment.amountMinor - (reserved._sum.amountMinor ?? 0n);
  const amountMinor = input.amountMinor ?? refundable;
  if (amountMinor <= 0n) return null;
  if (amountMinor > refundable) {
    throw semantic('The refund exceeds what is still refundable on this payment.', { refundableMinor: Number(refundable) });
  }
  const preorder = await tx.preorder.findUniqueOrThrow({ where: { id: payment.preorderId }, select: { batchId: true, organisationId: true } });
  const refund = await tx.refund.create({
    data: {
      paymentId: payment.id,
      preorderId: payment.preorderId,
      batchId: preorder.batchId,
      organisationId: preorder.organisationId,
      amountMinor,
      currency: payment.currency,
      reason: input.reason,
      status: 'PENDING',
      initiatedBy: input.initiatedBy.slice(0, 64),
      idempotencyKey,
    },
    select: { id: true },
  });
  await appendOutbox(tx, {
    eventType: 'preorder.refund_initiated',
    aggregateId: payment.preorderId,
    payload: { preorderId: payment.preorderId, amountMinor: Number(amountMinor), reason: input.reason },
  });
  return { refundId: refund.id, created: true, amountMinor };
}

type LockedPreorder = { id: string; status: $Enums.PreorderStatus; riskStatus: $Enums.PreorderRiskStatus; units: number; itemsSubtotalMinor: bigint; batchId: string };

/**
 * Takes a paid pre-order out of the batch and starts its full refund: counters are released
 * (committed for CLEAR, reserved capacity for HELD), the pre-order moves to REFUNDING and a
 * PENDING refund is created. Caller holds the batch and pre-order locks.
 */
export async function refundPreorderInTx(
  tx: MoneyTx,
  preorder: LockedPreorder,
  input: { reason: RefundReason; initiatedBy: string; now: Date; cancelReason?: string; amountMinor?: bigint; leavesBatch?: boolean; idempotencyKey?: string },
): Promise<{ refundId: string; created: boolean } | null> {
  const leavesBatch = input.leavesBatch ?? true;
  if (preorder.status === 'REFUNDING') {
    return createRefundInTx(tx, { preorderId: preorder.id, reason: input.reason, initiatedBy: input.initiatedBy, ...(input.amountMinor !== undefined ? { amountMinor: input.amountMinor } : {}), ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}) });
  }
  if (leavesBatch) {
    if (isCounted(preorder)) await uncommitPreorderFromBatch(tx, preorder.batchId, preorder);
    else if (preorder.riskStatus === 'HELD' && ['CONFIRMED', 'LOCKED'].includes(preorder.status)) await releaseReservedUnits(tx, preorder.batchId, preorder.units);
  }
  if (preorder.status !== 'COMPLETED') {
    await transitionPreorder(tx, preorder, 'REFUNDING', {
      ...(leavesBatch ? { cancelledAt: input.now, cancelReason: (input.cancelReason ?? input.reason).slice(0, 500) } : {}),
    });
  }
  return createRefundInTx(tx, {
    preorderId: preorder.id,
    reason: input.reason,
    initiatedBy: input.initiatedBy,
    ...(input.amountMinor !== undefined ? { amountMinor: input.amountMinor } : {}),
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}

/** Backoff between automatic attempts: 15 min, 2 h, then 12 h (bounded by the 24 h retry window). */
export function nextRefundAttemptAt(refund: { attempts: number; updatedAt: Date }): Date {
  const minutes = refund.attempts <= 1 ? 15 : refund.attempts === 2 ? 120 : 720;
  return new Date(refund.updatedAt.getTime() + minutes * 60_000);
}

interface ClaimedRefund {
  refund: Prisma.RefundGetPayload<{ include: { payment: true } }>;
}

async function moveToManual(tx: MoneyTx, refund: { id: string; status: $Enums.RefundStatus; preorderId: string; amountMinor: bigint; reason: RefundReason; organisationId: string }, reason: string, requestId: string): Promise<void> {
  await transitionRefund(tx, refund, 'MANUAL_REQUIRED', { lastError: reason.slice(0, 1000) });
  await appendOutbox(tx, {
    eventType: 'preorder.refund_failed',
    aggregateId: refund.preorderId,
    payload: { preorderId: refund.preorderId, amountMinor: Number(refund.amountMinor), reason: refund.reason },
  });
  await audit(tx, { userId: null, type: 'SYSTEM', requestId }, {
    organisationId: refund.organisationId,
    action: 'refund.manual_required',
    resourceType: 'Refund',
    resourceId: refund.id,
    reason,
  });
}

/**
 * Executes one refund attempt against the provider (idempotent): PENDING/FAILED → PROCESSING →
 * PROCESSED, or FAILED with backoff, then MANUAL_REQUIRED after `REFUND_MAX_ATTEMPTS` or the
 * 24 h window. Refunds on a payment with an open chargeback are frozen (§8.4).
 */
export async function executeRefund(ctx: MoneyContext, refundId: string, options: { force?: boolean; requestId?: string } = {}): Promise<'PROCESSED' | 'PENDING' | 'FAILED' | 'MANUAL_REQUIRED' | 'SKIPPED'> {
  const now = ctx.now();
  const requestId = options.requestId ?? `refund-executor:${refundId}`;
  const claim = await inTx(ctx.db, async (tx): Promise<ClaimedRefund | 'MANUAL_REQUIRED' | null> => {
    if (!(await lockRow(tx, 'refunds', refundId))) return null;
    const refund = await tx.refund.findUniqueOrThrow({ where: { id: refundId }, include: { payment: true } });
    if (refund.status !== 'PENDING' && refund.status !== 'FAILED') return null;
    if (refund.status === 'FAILED' && !options.force && now < nextRefundAttemptAt(refund)) return null;
    // Any chargeback that is not WON freezes provider refunds: the card network may repay (or has repaid) the buyer.
    const disputed = await tx.chargeback.count({ where: { paymentId: refund.paymentId, status: { not: 'WON' } } });
    if (disputed > 0) return null;
    const windowOver = now.getTime() - refund.initiatedAt.getTime() >= ctx.config.refundRetryWindowHours * 3_600_000;
    if (refund.status === 'FAILED' && (refund.attempts >= ctx.config.refundMaxAttempts || (windowOver && !options.force))) {
      await moveToManual(tx, refund, refund.lastError ?? 'Automatic refund attempts exhausted', requestId);
      return 'MANUAL_REQUIRED';
    }
    const capturedAt = refund.payment.capturedAt;
    if (!refund.payment.providerPaymentId || (capturedAt && now.getTime() - capturedAt.getTime() > PROVIDER_REFUND_MAX_AGE_DAYS * 86_400_000)) {
      const reason = refund.payment.providerPaymentId ? 'PAYMENT_TOO_OLD_FOR_PROVIDER_REFUND' : 'PAYMENT_NOT_AT_PROVIDER';
      await transitionRefund(tx, refund, 'PROCESSING', { attempts: { increment: 1 } });
      await transitionRefund(tx, refund, 'FAILED', { lastError: reason });
      await moveToManual(tx, refund, reason, requestId);
      return 'MANUAL_REQUIRED';
    }
    await transitionRefund(tx, refund, 'PROCESSING', { attempts: { increment: 1 }, lastError: null });
    return { refund };
  });
  if (claim === null) return 'SKIPPED';
  if (claim === 'MANUAL_REQUIRED') return 'MANUAL_REQUIRED';
  const { refund } = claim;
  const providerPaymentId = refund.payment.providerPaymentId as string;
  try {
    let providerRefund: ProviderRefund | undefined = (await ctx.provider.listRefunds(providerPaymentId)).find(
      (r) => r.refundRef === refund.id && r.status !== 'failed',
    );
    if (!providerRefund) {
      const refundedSoFar = refund.payment.refundedMinor;
      const reverseAll = refund.amountMinor === refund.payment.amountMinor - refundedSoFar;
      if (!reverseAll) await reverseHeldTransfers(ctx, refund.paymentId, refund.amountMinor, `refund-rev:${refund.id}`);
      providerRefund = await ctx.provider.createRefund({
        providerPaymentId,
        amountMinor: refund.amountMinor,
        reverseAll,
        speed: refund.speed === 'optimum' ? 'optimum' : 'normal',
        refundRef: refund.id,
        idempotencyKey: refund.idempotencyKey,
      });
    }
    if (providerRefund.status === 'processed') {
      await markRefundProcessed(ctx, refund.id, providerRefund, requestId);
      return 'PROCESSED';
    }
    if (providerRefund.status === 'failed') {
      return markRefundFailed(ctx, refund.id, providerRefund.failureReason ?? 'REFUND_FAILED', requestId);
    }
    await ctx.db.refund.update({ where: { id: refund.id }, data: { providerRefundId: providerRefund.providerRefundId } });
    return 'PENDING';
  } catch (error) {
    const message = error instanceof ProviderError ? `${error.code}: ${error.message}` : (error as Error).message;
    ctx.logger.warn('refund attempt failed', { refundId: refund.id, error: message });
    return markRefundFailed(ctx, refund.id, message, requestId);
  }
}

/**
 * Moves `amountMinor` out of a payment's on-hold transfers (C, then B, then A) into HunchLabs'
 * balance. Fetch-then-act: provider reversals are not idempotent, so each transfer's live
 * reversed amount is read first, and a reversal the database has not recorded yet (a crash
 * between the provider call and the update) counts towards this request instead of being
 * repeated. Returns what could not be covered (0 when fully reversed).
 */
export async function reverseHeldTransfers(ctx: MoneyContext, paymentId: string, amountMinor: bigint, keyPrefix: string): Promise<bigint> {
  const order: Record<$Enums.TransferKind, number> = { HOLDBACK: 0, MAIN: 1, ADVANCE: 2 };
  const transfers = (await ctx.db.providerTransfer.findMany({ where: { paymentId, onHold: true, status: { in: ['ON_HOLD', 'PARTIALLY_REVERSED'] } } })).sort(
    (a, b) => order[a.kind] - order[b.kind],
  );
  let needed = amountMinor;
  for (const transfer of transfers) {
    if (needed <= 0n) break;
    const live = await ctx.provider.fetchTransfer(transfer.providerTransferId);
    let reversed = transfer.reversedMinor;
    if (live.amountReversedMinor > reversed) {
      const unrecorded = live.amountReversedMinor - reversed;
      needed -= unrecorded < needed ? unrecorded : needed;
      reversed = live.amountReversedMinor;
      await ctx.db.providerTransfer.update({
        where: { id: transfer.id },
        data: { reversedMinor: reversed, status: reversed >= transfer.amountMinor ? 'REVERSED' : 'PARTIALLY_REVERSED' },
      });
      if (needed <= 0n) break;
    }
    const available = transfer.amountMinor - reversed;
    if (available <= 0n) continue;
    const take = needed < available ? needed : available;
    const after = await ctx.provider.reverseTransfer({
      providerTransferId: transfer.providerTransferId,
      amountMinor: take,
      idempotencyKey: `${keyPrefix}:${transfer.id}`,
    });
    const reversedMinor = after.amountReversedMinor > reversed + take ? after.amountReversedMinor : reversed + take;
    await ctx.db.providerTransfer.update({
      where: { id: transfer.id },
      data: { reversedMinor, status: reversedMinor >= transfer.amountMinor ? 'REVERSED' : 'PARTIALLY_REVERSED' },
    });
    needed -= take;
  }
  return needed > 0n ? needed : 0n;
}

/**
 * Applies a completed refund (provider-processed or Finance-paid) exactly once: ledger journal,
 * refund status, payment and pre-order totals, on-hold transfers, events, and the batch's
 * REFUNDING → REFUNDED step when nothing is left to refund.
 */
async function applyRefundCompletion(
  tx: MoneyTx,
  refundId: string,
  completion: { status: 'PROCESSED' | 'PROCESSED_MANUALLY'; providerRefundId?: string | null; arn?: string | null; processedAt: Date; approvedById?: string; manualPayoutRef?: string },
): Promise<boolean> {
  const head = await tx.refund.findUniqueOrThrow({ where: { id: refundId }, select: { batchId: true, preorderId: true, paymentId: true } });
  await lockRow(tx, 'batches', head.batchId);
  await lockRow(tx, 'preorders', head.preorderId);
  await lockRow(tx, 'payments', head.paymentId);
  await lockRow(tx, 'refunds', refundId);
  const refund = await tx.refund.findUniqueOrThrow({ where: { id: refundId }, include: { payment: true, preorder: true, batch: true } });
  if (TERMINAL_REFUND_STATUSES.includes(refund.status)) return false;
  if (completion.status === 'PROCESSED') {
    if (refund.status === 'PENDING' || refund.status === 'FAILED') await transitionRefund(tx, refund, 'PROCESSING');
    if (refund.status !== 'PROCESSING') return false;
  } else if (refund.status !== 'MANUAL_REQUIRED') {
    throw conflict('Only refunds in the manual queue can be completed manually.');
  }

  const late = isLatePayment(refund.payment);
  const heldLiability = await heldLiabilityForPreorder(tx, refund.preorderId);
  await postJournal(
    tx,
    refundJournal({
      refundId: refund.id,
      amountMinor: refund.amountMinor,
      heldLiabilityMinor: heldLiability,
      batchId: refund.batchId,
      organisationId: refund.organisationId,
      preorderId: refund.preorderId,
      occurredAt: completion.processedAt,
      manual: completion.status === 'PROCESSED_MANUALLY',
    }),
  );
  await transitionRefund(tx, refund, completion.status, {
    processedAt: completion.processedAt,
    lastError: null,
    ...(completion.providerRefundId ? { providerRefundId: completion.providerRefundId } : {}),
    ...(completion.arn ? { arn: completion.arn.slice(0, 64) } : {}),
    ...(completion.approvedById ? { approvedById: completion.approvedById } : {}),
    ...(completion.manualPayoutRef ? { manualPayoutRef: completion.manualPayoutRef.slice(0, 128) } : {}),
  });

  const payment = refund.payment;
  const refundedMinor = payment.refundedMinor + refund.amountMinor;
  const paymentTarget: $Enums.PaymentStatus = refundedMinor >= payment.amountMinor ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
  if (payment.status === 'DISPUTED') {
    await tx.payment.update({ where: { id: payment.id }, data: { refundedMinor } });
  } else {
    await transitionPayment(tx, payment, paymentTarget, { refundedMinor });
  }
  if (refundedMinor >= payment.amountMinor) {
    await tx.providerTransfer.updateMany({
      where: { paymentId: payment.id, onHold: true, status: { in: ['ON_HOLD', 'PARTIALLY_REVERSED', 'CREATED'] } },
      data: { status: 'REVERSED' },
    });
    const held = await tx.providerTransfer.findMany({ where: { paymentId: payment.id, status: 'REVERSED' }, select: { id: true, amountMinor: true, reversedMinor: true } });
    for (const transfer of held) {
      if (transfer.reversedMinor !== transfer.amountMinor) await tx.providerTransfer.update({ where: { id: transfer.id }, data: { reversedMinor: transfer.amountMinor } });
    }
  }

  if (!late) {
    const preorder = refund.preorder;
    const preorderRefunded = preorder.refundedMinor + refund.amountMinor;
    await tx.preorder.update({ where: { id: preorder.id }, data: { refundedMinor: preorderRefunded } });
    if (preorder.status === 'REFUNDING') {
      const open = await tx.refund.count({ where: { preorderId: preorder.id, status: { notIn: TERMINAL_REFUND_STATUSES } } });
      if (open === 0) {
        await transitionPreorder(tx, preorder, preorderRefunded >= preorder.paidMinor ? 'REFUNDED' : 'PARTIALLY_REFUNDED');
      }
    }
  }
  await appendOutbox(tx, {
    eventType: 'preorder.refunded',
    aggregateId: refund.preorderId,
    payload: { preorderId: refund.preorderId, amountMinor: Number(refund.amountMinor), reason: refund.reason },
  });
  await settleRefundingBatchIfDone(tx, refund.batch, completion.processedAt);
  return true;
}

/** REFUNDING → REFUNDED once every refund of the batch is complete and no paid pre-order is left. */
export async function settleRefundingBatchIfDone(tx: MoneyTx, batch: { id: string; status: $Enums.BatchStatus }, now: Date): Promise<boolean> {
  if (batch.status !== 'REFUNDING') return false;
  const openRefunds = await tx.refund.count({ where: { batchId: batch.id, status: { notIn: TERMINAL_REFUND_STATUSES } } });
  const unrefunded = await tx.preorder.count({ where: { batchId: batch.id, status: { in: ['CONFIRMED', 'LOCKED', 'REFUNDING'] } } });
  if (openRefunds > 0 || unrefunded > 0) return false;
  await transitionBatch(tx, batch, 'REFUNDED', { updatedAt: now });
  return true;
}

export async function markRefundProcessed(
  ctx: MoneyContext,
  refundId: string,
  providerRefund: { providerRefundId: string; arn: string | null },
  requestId = `refund:${refundId}`,
): Promise<boolean> {
  return inTx(ctx.db, async (tx) => {
    const applied = await applyRefundCompletion(tx, refundId, {
      status: 'PROCESSED',
      providerRefundId: providerRefund.providerRefundId,
      arn: providerRefund.arn,
      processedAt: ctx.now(),
    });
    if (applied) {
      const refund = await tx.refund.findUniqueOrThrow({ where: { id: refundId }, select: { organisationId: true } });
      await audit(tx, { userId: null, type: 'SYSTEM', requestId }, {
        organisationId: refund.organisationId,
        action: 'refund.processed',
        resourceType: 'Refund',
        resourceId: refundId,
        metadata: { providerRefundId: providerRefund.providerRefundId },
      });
    }
    return applied;
  });
}

export async function markRefundFailed(ctx: MoneyContext, refundId: string, reason: string, requestId = `refund:${refundId}`): Promise<'FAILED' | 'MANUAL_REQUIRED' | 'SKIPPED'> {
  const now = ctx.now();
  return inTx(ctx.db, async (tx) => {
    if (!(await lockRow(tx, 'refunds', refundId))) return 'SKIPPED';
    const refund = await tx.refund.findUniqueOrThrow({ where: { id: refundId } });
    if (refund.status !== 'PROCESSING') return 'SKIPPED';
    await transitionRefund(tx, refund, 'FAILED', { lastError: reason.slice(0, 1000) });
    const windowOver = now.getTime() - refund.initiatedAt.getTime() >= ctx.config.refundRetryWindowHours * 3_600_000;
    if (refund.attempts >= ctx.config.refundMaxAttempts || windowOver) {
      await moveToManual(tx, refund, reason, requestId);
      return 'MANUAL_REQUIRED';
    }
    return 'FAILED';
  });
}

/** Worker sweep: due PENDING and FAILED refunds, oldest first, at most `ratePerSecond` provider calls per second. */
export async function sweepRefunds(ctx: MoneyContext, options: { limit?: number; ratePerSecond?: number; sleep?: (ms: number) => Promise<void> } = {}): Promise<Record<string, number>> {
  const rows = await ctx.db.refund.findMany({
    where: { status: { in: ['PENDING', 'FAILED'] } },
    orderBy: { initiatedAt: 'asc' },
    take: options.limit ?? 200,
    select: { id: true },
  });
  const counts: Record<string, number> = {};
  const gapMs = Math.ceil(1000 / (options.ratePerSecond ?? 20));
  for (const row of rows) {
    const result = await executeRefund(ctx, row.id);
    counts[result] = (counts[result] ?? 0) + 1;
    if (result !== 'SKIPPED' && options.sleep) await options.sleep(gapMs);
  }
  return counts;
}

// ---------------------------------------------------------------- admin (Finance) actions

export async function retryRefund(ctx: MoneyContext, actor: MoneyActor, refundId: string, note?: string): Promise<string> {
  const refund = await ctx.db.refund.findUnique({ where: { id: refundId } });
  if (!refund) throw notFound('Refund');
  if (refund.status !== 'FAILED') throw conflict('Only a failed refund can be retried.', { status: refund.status });
  await inTx(ctx.db, (tx) =>
    audit(tx, actor, {
      organisationId: refund.organisationId,
      action: 'refund.retry_requested',
      resourceType: 'Refund',
      resourceId: refundId,
      ...(note ? { reason: note } : {}),
    }),
  );
  return executeRefund(ctx, refundId, { force: true, requestId: actor.requestId });
}

export interface ManualRefundRecordInput {
  destination: { method: 'UPI'; vpa: string } | { method: 'NEFT'; accountHolderName: string; accountNumber: string; ifsc: string };
  amountMinor: bigint;
  bankReference: string;
  paidAt: Date;
  proofAssetId?: string;
  /** Why the refund was completed by hand (audited). */
  reason?: string;
}

/** Maker step: Finance records the out-of-band UPI/NEFT payment. Account numbers are never stored, only masked. */
export async function recordManualRefund(ctx: MoneyContext, actor: MoneyActor, refundId: string, input: ManualRefundRecordInput): Promise<void> {
  if (!actor.userId) throw new MoneyError('FORBIDDEN', 403, 'A staff member must record manual refunds.');
  await inTx(ctx.db, async (tx) => {
    if (!(await lockRow(tx, 'refunds', refundId))) throw notFound('Refund');
    const refund = await tx.refund.findUniqueOrThrow({ where: { id: refundId } });
    if (refund.status !== 'MANUAL_REQUIRED') throw conflict('Only refunds in the manual queue can be recorded.', { status: refund.status });
    if (refund.manualPayoutRef) throw conflict('A manual payment is already recorded for this refund.');
    const disputed = await tx.chargeback.count({ where: { paymentId: refund.paymentId, status: { not: 'WON' } } });
    if (disputed > 0) throw conflict('A chargeback covers this payment; do not pay the buyer twice.');
    if (input.amountMinor !== refund.amountMinor) throw semantic('The amount must equal the refund amount.', { refundAmountMinor: Number(refund.amountMinor) });
    if (input.paidAt.getTime() > ctx.now().getTime() + 5 * 60_000) throw semantic('paidAt cannot be in the future.');
    await tx.refund.update({ where: { id: refundId }, data: { manualPayoutRef: input.bankReference.slice(0, 128) } });
    const destination =
      input.destination.method === 'UPI'
        ? { method: 'UPI', vpaHash: ctx.fingerprints.hash(input.destination.vpa) }
        : { method: 'NEFT', ifsc: input.destination.ifsc, accountLast4: input.destination.accountNumber.slice(-4) };
    await audit(tx, actor, {
      organisationId: refund.organisationId,
      action: 'refund.manual_recorded',
      resourceType: 'Refund',
      resourceId: refundId,
      metadata: {
        destination,
        paidAt: input.paidAt.toISOString(),
        recordedById: actor.userId,
        proofAssetId: input.proofAssetId ?? null,
        amountMinor: Number(input.amountMinor),
        reason: input.reason?.slice(0, 500) ?? null,
      },
    });
  });
}

/** Checker step: a second Finance member confirms; on-hold transfers are reversed and the refund is booked. */
export async function approveManualRefund(ctx: MoneyContext, actor: MoneyActor, refundId: string): Promise<void> {
  if (!actor.userId) throw new MoneyError('FORBIDDEN', 403, 'A staff member must approve manual refunds.');
  const refund = await ctx.db.refund.findUnique({ where: { id: refundId }, include: { payment: true } });
  if (!refund) throw notFound('Refund');
  if (refund.status !== 'MANUAL_REQUIRED' || !refund.manualPayoutRef) throw conflict('Record the manual payment before approving it.', { status: refund.status });
  const recorded = await ctx.db.auditLog.findFirst({
    where: { resourceType: 'Refund', resourceId: refundId, action: 'refund.manual_recorded' },
    orderBy: { createdAt: 'desc' },
  });
  const recorderId = recorded?.actorId ?? null;
  if (!recorderId || recorderId === actor.userId || refund.initiatedBy === `ADMIN:${actor.userId}`) {
    throw new MoneyError('MAKER_CHECKER_VIOLATION', 403, 'A different Finance member must approve this manual refund.');
  }
  const meta = (recorded?.metadata ?? {}) as { paidAt?: string };
  // Money paid from HunchLabs' bank: pull the buyer's held money back from the seller's on-hold transfers.
  await reverseHeldTransfers(ctx, refund.paymentId, refund.amountMinor, `manual-refund:${refundId}`);
  await inTx(ctx.db, async (tx) => {
    const applied = await applyRefundCompletion(tx, refundId, {
      status: 'PROCESSED_MANUALLY',
      processedAt: meta.paidAt ? new Date(meta.paidAt) : ctx.now(),
      approvedById: actor.userId as string,
    });
    if (!applied) throw conflict('The refund was already completed.');
    await audit(tx, actor, {
      organisationId: refund.organisationId,
      action: 'refund.manual_approved',
      resourceType: 'Refund',
      resourceId: refundId,
      metadata: { recordedById: recorderId },
    });
  });
}

/** Admin view of refund rows (manual queue, failures). */
export function refundRetryDueAt(refund: { status: $Enums.RefundStatus; attempts: number; updatedAt: Date }): Date | null {
  return refund.status === 'FAILED' ? nextRefundAttemptAt(refund) : null;
}

export const refundWindowEndsAt = (refund: { initiatedAt: Date }, hours: number): Date => addHours(refund.initiatedAt, hours);

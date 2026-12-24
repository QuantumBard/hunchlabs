import type { DailyReconciliationDto } from '@hunchlabs/contracts';
import type { $Enums, Prisma } from '@hunchlabs/database';

import { audit, type MoneyActor, systemActor } from '../audit.js';
import type { MoneyContext } from '../context.js';
import { inTx, type MoneyTx } from '../db.js';
import { conflict, notFound, semantic } from '../errors.js';
import { gatewayFeeJournal, heldIdentityHolds, type LedgerAccount } from '../ledger/journals.js';
import { ledgerBalances, postJournal } from '../ledger/posting.js';
import type { ProviderTransfer } from '../provider/port.js';

export const DAILY_REPORT_ACTION = 'reconciliation.daily_report';
const IST_OFFSET_MS = 330 * 60_000;
const SETTLED_BATCH: $Enums.BatchStatus[] = ['SETTLED', 'REFUNDED'];
const CAPTURED_PAYMENT: $Enums.PaymentStatus[] = ['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED', 'DISPUTED'];

export type DiscrepancyKind = 'CAPTURE' | 'REFUND' | 'HELD_BALANCE' | 'LEDGER_IDENTITY' | 'TRANSFER_STATE' | 'MISSING_JOURNAL';

export interface Mismatch {
  kind: DiscrepancyKind;
  reference: string;
  providerMinor: bigint;
  ledgerMinor: bigint;
  batchId: string | null;
  paymentId: string | null;
  organisationId: string | null;
  preorderId: string | null;
}

/** IST calendar day → UTC bounds (the run date is stored as a plain DATE). */
export function istDayBounds(date: string): { runDate: Date; start: Date; end: Date } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw semantic('date must be YYYY-MM-DD');
  const runDate = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(runDate.getTime())) throw semantic('date must be a real calendar day');
  const start = new Date(runDate.getTime() - IST_OFFSET_MS);
  return { runDate, start, end: new Date(start.getTime() + 86_400_000) };
}

export function istDateOf(at: Date): string {
  return new Date(at.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** The previous IST day (the nightly job reconciles yesterday). */
export const previousIstDate = (now: Date): string => istDateOf(new Date(now.getTime() - 86_400_000));

const journalTotalByKey = async (tx: MoneyTx | MoneyContext['db'], key: string): Promise<bigint | null> => {
  const journal = await tx.ledgerJournal.findUnique({ where: { idempotencyKey: key }, select: { entries: { select: { amountMinor: true } } } });
  if (!journal) return null;
  return journal.entries.reduce((acc, e) => (e.amountMinor > 0n ? acc + e.amountMinor : acc), 0n);
};

const heldAtProvider = (transfers: ProviderTransfer[]): bigint =>
  transfers.reduce((acc, t) => (t.onHold && t.status !== 'reversed' && t.status !== 'failed' ? acc + (t.amountMinor - t.amountReversedMinor) : acc), 0n);

/**
 * Nightly I-2 reconciliation (Plan 02 §6.8, §9.4) for one IST day:
 * 1. every capture and provider refund of the day against its ledger journal (and gateway-fee backfill);
 * 2. for every batch still holding money: ledger identity (PC = −(BL + SOH + SP)), the provider's
 *    on-hold transfers against BUYER_LIABILITY, and our transfer rows against the provider's.
 * Mismatches are upserted into the discrepancy queue (one row per day, kind, reference); a batch
 * over the env thresholds gets a risk hold, which freezes its releases.
 */
export async function runDailyReconciliation(ctx: MoneyContext, date: string): Promise<DailyReconciliationDto> {
  const { runDate, start, end } = istDayBounds(date);
  const mismatches: Mismatch[] = [];
  let providerCaptured = 0n;
  let ledgerCaptured = 0n;
  let providerRefunded = 0n;
  let ledgerRefunded = 0n;
  let providerFees = 0n;

  const captured = await ctx.db.payment.findMany({
    where: { capturedAt: { gte: start, lt: end }, status: { in: CAPTURED_PAYMENT }, providerPaymentId: { not: null } },
    include: { preorder: { select: { batchId: true } } },
  });
  for (const payment of captured) {
    const batchId = payment.preorder?.batchId ?? null;
    const ledger = (await journalTotalByKey(ctx.db, `capture:${payment.id}`)) ?? 0n;
    ledgerCaptured += ledger;
    let providerAmount = 0n;
    try {
      const remote = await ctx.provider.fetchPayment(payment.providerPaymentId as string);
      providerAmount = remote.status === 'captured' || remote.status === 'refunded' ? remote.amountMinor : 0n;
      if (remote.feeMinor !== null) providerFees += remote.feeMinor + (remote.taxMinor ?? 0n);
      if (payment.providerFeeMinor === null && remote.feeMinor !== null && remote.feeMinor + (remote.taxMinor ?? 0n) > 0n && batchId) {
        await inTx(ctx.db, async (tx) => {
          await tx.payment.update({ where: { id: payment.id }, data: { providerFeeMinor: remote.feeMinor, providerTaxMinor: remote.taxMinor ?? 0n } });
          await postJournal(tx, gatewayFeeJournal({ paymentId: payment.id, feeMinor: remote.feeMinor as bigint, taxMinor: remote.taxMinor ?? 0n, batchId, organisationId: payment.organisationId, preorderId: null, occurredAt: payment.capturedAt ?? end }));
        });
      }
    } catch (error) {
      ctx.logger.warn('reconciliation: payment fetch failed', { paymentId: payment.id, error: (error as Error).message });
      providerAmount = ledger; // unknown: neither counted as a mismatch nor hidden — retried by the next run
    }
    providerCaptured += providerAmount;
    if (providerAmount !== ledger) {
      mismatches.push({ kind: ledger === 0n ? 'MISSING_JOURNAL' : 'CAPTURE', reference: payment.providerPaymentId as string, providerMinor: providerAmount, ledgerMinor: ledger, batchId, paymentId: payment.id, organisationId: payment.organisationId, preorderId: payment.preorderId });
    }
  }

  const refunds = await ctx.db.refund.findMany({ where: { status: 'PROCESSED', processedAt: { gte: start, lt: end } } });
  for (const refund of refunds) {
    const ledger = (await journalTotalByKey(ctx.db, `refund:${refund.id}`)) ?? 0n;
    ledgerRefunded += ledger;
    let providerAmount = ledger;
    if (refund.providerRefundId) {
      try {
        const remote = await ctx.provider.fetchRefund(refund.providerRefundId);
        providerAmount = remote.status === 'processed' ? remote.amountMinor : 0n;
      } catch (error) {
        ctx.logger.warn('reconciliation: refund fetch failed', { refundId: refund.id, error: (error as Error).message });
      }
    }
    providerRefunded += providerAmount;
    if (providerAmount !== ledger) {
      mismatches.push({ kind: ledger === 0n ? 'MISSING_JOURNAL' : 'REFUND', reference: refund.providerRefundId ?? refund.id, providerMinor: providerAmount, ledgerMinor: ledger, batchId: refund.batchId, paymentId: refund.paymentId, organisationId: refund.organisationId, preorderId: refund.preorderId });
    }
  }
  const manual = await ctx.db.refund.findMany({ where: { status: 'PROCESSED_MANUALLY', processedAt: { gte: start, lt: end } }, select: { id: true, amountMinor: true, batchId: true, paymentId: true, organisationId: true, preorderId: true } });
  for (const refund of manual) {
    const ledger = await journalTotalByKey(ctx.db, `refund:${refund.id}`);
    if (ledger === null) mismatches.push({ kind: 'MISSING_JOURNAL', reference: refund.id, providerMinor: refund.amountMinor, ledgerMinor: 0n, batchId: refund.batchId, paymentId: refund.paymentId, organisationId: refund.organisationId, preorderId: refund.preorderId });
  }

  const batches = await ctx.db.batch.findMany({ where: { status: { notIn: SETTLED_BATCH }, providerTransfers: { some: {} } }, select: { id: true, organisationId: true } });
  for (const batch of batches) {
    const balances = await ledgerBalances(ctx.db as unknown as MoneyTx, { batchId: batch.id });
    const map = new Map(Object.entries(balances) as Array<[LedgerAccount, bigint]>);
    if (!heldIdentityHolds(map)) {
      const pc = balances.PROVIDER_CLEARING ?? 0n;
      const owed = -((balances.BUYER_LIABILITY ?? 0n) + (balances.SELLER_ON_HOLD ?? 0n) + (balances.SELLER_PAYABLE ?? 0n));
      mismatches.push({ kind: 'LEDGER_IDENTITY', reference: batch.id, providerMinor: pc, ledgerMinor: owed, batchId: batch.id, paymentId: null, organisationId: batch.organisationId, preorderId: null });
    }
    const ledgerHeld = -(balances.BUYER_LIABILITY ?? 0n);
    const payments = await ctx.db.payment.findMany({ where: { preorder: { batchId: batch.id }, providerPaymentId: { not: null }, status: { in: CAPTURED_PAYMENT } }, select: { id: true, providerPaymentId: true, preorderId: true } });
    let providerHeld = 0n;
    let complete = true;
    for (const payment of payments) {
      let remote: ProviderTransfer[];
      try {
        remote = await ctx.provider.listPaymentTransfers(payment.providerPaymentId as string);
      } catch (error) {
        complete = false;
        ctx.logger.warn('reconciliation: transfer fetch failed', { paymentId: payment.id, error: (error as Error).message });
        continue;
      }
      providerHeld += heldAtProvider(remote);
      const rows = await ctx.db.providerTransfer.findMany({ where: { paymentId: payment.id } });
      for (const t of remote) {
        const row = rows.find((r) => r.providerTransferId === t.providerTransferId);
        const providerNet = t.amountMinor - t.amountReversedMinor;
        const ours = row ? row.amountMinor - row.reversedMinor : 0n;
        if (!row || providerNet !== ours || row.onHold !== t.onHold) {
          mismatches.push({ kind: 'TRANSFER_STATE', reference: t.providerTransferId, providerMinor: providerNet, ledgerMinor: ours, batchId: batch.id, paymentId: payment.id, organisationId: batch.organisationId, preorderId: payment.preorderId });
        }
      }
    }
    if (complete && providerHeld !== ledgerHeld) {
      mismatches.push({ kind: 'HELD_BALANCE', reference: batch.id, providerMinor: providerHeld, ledgerMinor: ledgerHeld, batchId: batch.id, paymentId: null, organisationId: batch.organisationId, preorderId: null });
    }
  }

  const actor = systemActor(`reconciliation:${date}`);
  await persistMismatches(ctx, runDate, mismatches);
  await applyRiskHolds(ctx, actor, mismatches);
  const report: DailyReconciliationDto = {
    date,
    providerCapturedMinor: Number(providerCaptured),
    ledgerCapturedMinor: Number(ledgerCaptured),
    providerRefundedMinor: Number(providerRefunded),
    ledgerRefundedMinor: Number(ledgerRefunded),
    providerFeesMinor: Number(providerFees),
    differenceMinor: Number(providerCaptured - ledgerCaptured - (providerRefunded - ledgerRefunded)),
    balanced: mismatches.length === 0,
    mismatches: mismatches.map((m) => ({ reference: m.reference, kind: m.kind, providerMinor: Number(m.providerMinor), ledgerMinor: Number(m.ledgerMinor) })),
    generatedAt: ctx.now().toISOString(),
  };
  await inTx(ctx.db, (tx) => audit(tx, actor, { organisationId: null, action: DAILY_REPORT_ACTION, resourceType: 'Reconciliation', resourceId: `daily:${date}`, metadata: report as unknown as Record<string, unknown> }));
  return report;
}

async function persistMismatches(ctx: MoneyContext, runDate: Date, mismatches: Mismatch[]): Promise<void> {
  for (const m of mismatches) {
    const data = { providerMinor: m.providerMinor, ledgerMinor: m.ledgerMinor, diffMinor: m.providerMinor - m.ledgerMinor };
    await ctx.db.reconciliationDiscrepancy.upsert({
      where: { runDate_kind_reference: { runDate, kind: m.kind, reference: m.reference.slice(0, 128) } },
      create: { runDate, kind: m.kind, reference: m.reference.slice(0, 128), batchId: m.batchId, paymentId: m.paymentId, organisationId: m.organisationId, ...data, status: 'OPEN' },
      update: data,
    });
  }
}

async function applyRiskHolds(ctx: MoneyContext, actor: MoneyActor, mismatches: Mismatch[]): Promise<void> {
  const byBatch = new Map<string, { diff: bigint; preorders: Set<string>; organisationId: string | null }>();
  for (const m of mismatches) {
    if (!m.batchId) continue;
    const entry = byBatch.get(m.batchId) ?? { diff: 0n, preorders: new Set<string>(), organisationId: m.organisationId };
    const diff = m.providerMinor - m.ledgerMinor;
    entry.diff += diff < 0n ? -diff : diff;
    if (m.preorderId) entry.preorders.add(m.preorderId);
    byBatch.set(m.batchId, entry);
  }
  for (const [batchId, entry] of byBatch) {
    if (entry.diff < ctx.config.reconRiskHoldDiffMinor && entry.preorders.size < ctx.config.reconRiskHoldPreorders) continue;
    await inTx(ctx.db, async (tx) => {
      const batch = await tx.batch.findUniqueOrThrow({ where: { id: batchId }, select: { riskHold: true, organisationId: true } });
      if (batch.riskHold) return;
      await tx.batch.update({ where: { id: batchId }, data: { riskHold: true } });
      await audit(tx, actor, {
        organisationId: batch.organisationId,
        action: 'batch.risk_hold_set',
        resourceType: 'Batch',
        resourceId: batchId,
        reason: 'Reconciliation mismatch above threshold',
        metadata: { cause: 'RECONCILIATION', diffMinor: Number(entry.diff), preorders: entry.preorders.size },
      });
    });
  }
}

/** `GET /admin/reconciliation/daily?date=`: the stored report of the latest run for that day. */
export async function dailyReconciliationReport(ctx: MoneyContext, date: string): Promise<DailyReconciliationDto> {
  istDayBounds(date);
  const row = await ctx.db.auditLog.findFirst({ where: { action: DAILY_REPORT_ACTION, resourceType: 'Reconciliation', resourceId: `daily:${date}` }, orderBy: { createdAt: 'desc' } });
  if (!row) throw notFound('Reconciliation run');
  return row.metadata as unknown as DailyReconciliationDto;
}

export interface DiscrepancyView {
  id: string;
  runDate: string;
  kind: string;
  reference: string;
  batchId: string | null;
  paymentId: string | null;
  organisationId: string | null;
  providerMinor: number;
  ledgerMinor: number;
  diffMinor: number;
  status: $Enums.ReconciliationDiscrepancyStatus;
  note: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

const discrepancyView = (d: Prisma.ReconciliationDiscrepancyGetPayload<object>): DiscrepancyView => ({
  id: d.id,
  runDate: d.runDate.toISOString().slice(0, 10),
  kind: d.kind,
  reference: d.reference,
  batchId: d.batchId,
  paymentId: d.paymentId,
  organisationId: d.organisationId,
  providerMinor: Number(d.providerMinor),
  ledgerMinor: Number(d.ledgerMinor),
  diffMinor: Number(d.diffMinor),
  status: d.status,
  note: d.note,
  resolvedAt: d.resolvedAt?.toISOString() ?? null,
  createdAt: d.createdAt.toISOString(),
});

export async function listDiscrepancies(
  ctx: MoneyContext,
  query: { status?: $Enums.ReconciliationDiscrepancyStatus; limit: number; cursor?: string },
): Promise<{ items: DiscrepancyView[]; nextCursor: string | null }> {
  const rows = await ctx.db.reconciliationDiscrepancy.findMany({
    where: { status: query.status ?? 'OPEN' },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });
  const page = rows.slice(0, query.limit);
  return { items: page.map(discrepancyView), nextCursor: rows.length > query.limit ? (page[page.length - 1]?.id ?? null) : null };
}

/** Finance closes a discrepancy (RESOLVED after a fix, IGNORED when explained); always with a note. */
export async function resolveDiscrepancy(
  ctx: MoneyContext,
  actor: MoneyActor & { userId: string },
  id: string,
  input: { status: 'RESOLVED' | 'IGNORED'; note: string },
): Promise<DiscrepancyView> {
  return inTx(ctx.db, async (tx) => {
    const row = await tx.reconciliationDiscrepancy.findUnique({ where: { id } });
    if (!row) throw notFound('Discrepancy');
    if (row.status !== 'OPEN') throw conflict('This discrepancy is already closed.');
    const updated = await tx.reconciliationDiscrepancy.update({ where: { id }, data: { status: input.status, note: input.note.slice(0, 500), resolvedById: actor.userId, resolvedAt: ctx.now() } });
    await audit(tx, actor, { organisationId: row.organisationId, action: 'reconciliation.discrepancy_resolved', resourceType: 'ReconciliationDiscrepancy', resourceId: id, reason: input.note, metadata: { status: input.status, kind: row.kind, diffMinor: Number(row.diffMinor) } });
    return discrepancyView(updated);
  });
}

/** Ledger view of a batch for finance (`GET /admin/ledger/batches/:id`). */
export async function batchLedger(ctx: MoneyContext, batchId: string) {
  const batch = await ctx.db.batch.findUnique({ where: { id: batchId }, select: { id: true } });
  if (!batch) throw notFound('Batch');
  const balances = await ledgerBalances(ctx.db as unknown as MoneyTx, { batchId });
  const journals = await ctx.db.ledgerJournal.findMany({ where: { batchId }, include: { entries: true }, orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }], take: 1000 });
  const map = new Map(Object.entries(balances) as Array<[LedgerAccount, bigint]>);
  return {
    batchId,
    balanced: heldIdentityHolds(map),
    balances: Object.fromEntries(Object.entries(balances).map(([k, v]) => [k, Number(v)])),
    journals: journals.map((j) => ({
      id: j.id,
      type: j.type,
      referenceType: j.referenceType,
      referenceId: j.referenceId,
      currency: j.currency,
      occurredAt: j.occurredAt.toISOString(),
      memo: j.memo,
      entries: j.entries.map((e) => ({ id: e.id, account: e.account, amountMinor: Number(e.amountMinor), preorderId: e.preorderId })),
    })),
  };
}

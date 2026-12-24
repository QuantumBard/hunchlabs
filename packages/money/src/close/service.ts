import type { $Enums } from '@hunchlabs/database';
import { evaluateBatchFunding } from '@hunchlabs/domain';

import { audit, type MoneyActor, systemActor } from '../audit.js';
import { expireReservationInTx } from '../checkout/service.js';
import type { MoneyContext } from '../context.js';
import { inTx, type MoneyTx } from '../db.js';
import { conflict, notFound } from '../errors.js';
import { appendOutbox } from '../outbox.js';
import { refundPreorderInTx, settleRefundingBatchIfDone, type RefundReason } from '../refunds/service.js';
import { detectFundingSignals, openBatchSignalCodes } from '../risk/service.js';
import { AWAITING_PAYMENT_STATUSES, closeAtOf, COUNTING_STATUSES, lockBatch, transitionBatch, transitionPreorder, type BatchTerms, type BatchWithTerms } from '../shared.js';
import { addDays } from '../util.js';

type LockedBatch = BatchWithTerms & { currentTerms: BatchTerms };
export type CloseOutcome = 'OPEN' | 'AWAIT_PAYMENT_GRACE' | 'NEEDS_REVIEW' | 'FUNDED' | 'FAILED' | 'SKIPPED';

const EVALUABLE: $Enums.BatchStatus[] = ['LIVE', 'PAUSED', 'CLOSING'];

async function committedTotals(tx: MoneyTx, batchId: string): Promise<{ capital: bigint; count: number }> {
  const agg = await tx.preorder.aggregate({
    where: { batchId, status: { in: COUNTING_STATUSES }, riskStatus: 'CLEAR' },
    _sum: { itemsSubtotalMinor: true },
    _count: { _all: true },
  });
  return { capital: agg._sum.itemsSubtotalMinor ?? 0n, count: agg._count._all };
}

async function expireAwaiting(tx: MoneyTx, batchId: string, now: Date): Promise<void> {
  const awaiting = await tx.preorder.findMany({ where: { batchId, status: { in: AWAITING_PAYMENT_STATUSES } } });
  for (const preorder of awaiting) await expireReservationInTx(tx, preorder, now, 'BATCH_CLOSED');
}

/** Starts full refunds for every paid pre-order still in the batch (CLEAR and HELD). Caller holds the batch lock. */
export async function refundAllPaidPreorders(tx: MoneyTx, batch: LockedBatch, input: { reason: RefundReason; initiatedBy: string; now: Date; cancelReason: string }): Promise<number> {
  const paid = await tx.preorder.findMany({ where: { batchId: batch.id, status: { in: ['CONFIRMED', 'LOCKED', 'REFUNDING'] }, riskStatus: { not: 'VOIDED' } } });
  let created = 0;
  for (const preorder of paid) {
    const refund = await refundPreorderInTx(tx, preorder, input);
    if (refund?.created) created += 1;
  }
  return created;
}

async function failBatchInTx(ctx: MoneyContext, tx: MoneyTx, batch: LockedBatch, now: Date, requestId: string, actor: MoneyActor, reason: string): Promise<void> {
  const totals = await committedTotals(tx, batch.id);
  await transitionBatch(tx, batch, 'FAILED', { failedAt: now, closedAt: batch.closedAt ?? now });
  await expireAwaiting(tx, batch.id, now);
  await transitionBatch(tx, batch, 'REFUNDING');
  await refundAllPaidPreorders(tx, batch, { reason: 'BATCH_FAILED', initiatedBy: actor.userId ? `ADMIN:${actor.userId}` : 'SYSTEM', now, cancelReason: reason });
  await appendOutbox(tx, {
    eventType: 'batch.failed',
    aggregateId: batch.id,
    payload: { batchId: batch.id, committedCapitalMinor: Number(totals.capital), preorderCount: totals.count },
  });
  await audit(tx, actor, { organisationId: batch.organisationId, action: 'batch.failed', resourceType: 'Batch', resourceId: batch.id, reason, metadata: { committedCapitalMinor: Number(totals.capital), requestId } });
  await settleRefundingBatchIfDone(tx, batch, now);
}

/**
 * Close evaluation (Plan 02 §5.4) under `SELECT … FOR UPDATE`: at closeAt the batch moves to
 * CLOSING; after the payment grace the goal is decided on committed capital (HELD pre-orders
 * excluded) via the domain evaluator. CONCENTRATION / LATE_SURGE keep a met goal in review;
 * FUNDED locks the counted pre-orders; FAILED starts the refund fan-out in the same transaction.
 */
export async function evaluateBatchClose(ctx: MoneyContext, batchId: string, requestId = `close:${batchId}`): Promise<CloseOutcome> {
  const now = ctx.now();
  return inTx(ctx.db, async (tx) => {
    const batch = await lockBatch(tx, batchId);
    if (!EVALUABLE.includes(batch.status)) return 'SKIPPED';
    const terms = batch.currentTerms;
    const closeAt = closeAtOf(batch, terms);
    if (now.getTime() < closeAt.getTime()) return 'OPEN';
    if (batch.status === 'LIVE') await transitionBatch(tx, batch, 'CLOSING', { closedAt: closeAt });

    const pendingPaymentCount = await tx.preorder.count({ where: { batchId, status: { in: AWAITING_PAYMENT_STATUSES } } });
    let totals = await committedTotals(tx, batchId);
    const decide = async () =>
      evaluateBatchFunding({
        batchStatus: batch.status,
        paymentMode: batch.paymentMode,
        targetCapitalMinor: terms.targetCapitalMinor,
        committedCapitalMinor: totals.capital,
        closeAt,
        now,
        pendingPaymentCount,
        openRiskSignals: await openBatchSignalCodes(tx, batchId),
        graceMinutes: ctx.config.paymentGraceMinutes,
      });
    let decision = await decide();
    if (decision.outcome === 'FUNDED') {
      const created = await detectFundingSignals(tx, batch, closeAt);
      if (created.length > 0) {
        totals = await committedTotals(tx, batchId);
        decision = await decide();
      }
    }
    switch (decision.outcome) {
      case 'OPEN':
      case 'AWAIT_PAYMENT_GRACE':
      case 'COLLECTING':
        return decision.outcome === 'COLLECTING' ? 'SKIPPED' : decision.outcome;
      case 'NEEDS_REVIEW': {
        const flagged = await tx.auditLog.findFirst({ where: { resourceType: 'Batch', resourceId: batchId, action: 'batch.funding_review_required' } });
        if (!flagged) {
          await audit(tx, systemActor(requestId), {
            organisationId: batch.organisationId,
            action: 'batch.funding_review_required',
            resourceType: 'Batch',
            resourceId: batchId,
            metadata: { openSignals: decision.openSignals, reviewDueAt: addDays(now, 1).toISOString() },
          });
        }
        return 'NEEDS_REVIEW';
      }
      case 'FUNDED': {
        await transitionBatch(tx, batch, 'FUNDED', { fundedAt: now, closedAt: batch.closedAt ?? closeAt });
        await expireAwaiting(tx, batchId, now);
        const counted = await tx.preorder.findMany({ where: { batchId, status: 'CONFIRMED', riskStatus: 'CLEAR' } });
        for (const preorder of counted) await transitionPreorder(tx, preorder, 'LOCKED', { lockedAt: now });
        await appendOutbox(tx, {
          eventType: 'batch.funded',
          aggregateId: batchId,
          payload: { batchId, committedCapitalMinor: Number(totals.capital), preorderCount: totals.count },
        });
        await audit(tx, systemActor(requestId), {
          organisationId: batch.organisationId,
          action: 'batch.funded',
          resourceType: 'Batch',
          resourceId: batchId,
          metadata: { committedCapitalMinor: Number(totals.capital), preorderCount: totals.count, targetCapitalMinor: Number(terms.targetCapitalMinor) },
        });
        return 'FUNDED';
      }
      case 'FAILED':
        await failBatchInTx(ctx, tx, batch, now, requestId, systemActor(requestId), 'Batch goal not met by the close');
        return 'FAILED';
      default:
        return 'SKIPPED';
    }
  });
}

/** Worker sweep: every evaluable batch whose closeAt has passed. */
export async function sweepBatchCloses(ctx: MoneyContext): Promise<Record<CloseOutcome, number>> {
  const now = ctx.now();
  const due = await ctx.db.batch.findMany({
    where: {
      status: { in: EVALUABLE },
      OR: [{ currentTerms: { cutoffAt: { lte: now } } }, { scheduledCloseAt: { lte: now } }],
    },
    select: { id: true },
    take: 200,
  });
  const counts: Record<CloseOutcome, number> = { OPEN: 0, AWAIT_PAYMENT_GRACE: 0, NEEDS_REVIEW: 0, FUNDED: 0, FAILED: 0, SKIPPED: 0 };
  for (const row of due) {
    try {
      counts[await evaluateBatchClose(ctx, row.id)] += 1;
    } catch (error) {
      ctx.logger.error('close evaluation failed', { batchId: row.id, error: (error as Error).message });
    }
  }
  return counts;
}

/** `POST /admin/batches/:id/force-fail` (`admin.batch:intervene`): FAILED → refunds, any time before FUNDED. */
export async function forceFailBatch(ctx: MoneyContext, actor: MoneyActor, batchId: string, reason: string): Promise<void> {
  const now = ctx.now();
  await inTx(ctx.db, async (tx) => {
    const batch = await lockBatch(tx, batchId);
    if (!EVALUABLE.includes(batch.status)) throw conflict('Only a batch that has not been decided can be failed.', { status: batch.status });
    await failBatchInTx(ctx, tx, batch, now, actor.requestId, actor, reason);
  });
}

/**
 * Batch cancellation after money was taken (admin force-cancel, seller cancel, or catalog's
 * `batch.cancelled`): CANCELLED → REFUNDING with full refunds for every paid, unshipped
 * pre-order. Idempotent: re-running only fills in missing refunds.
 */
export async function cancelBatchWithRefunds(
  ctx: MoneyContext,
  actor: MoneyActor,
  batchId: string,
  input: { reason: string; initiatedBy: 'SELLER' | 'ADMIN' | 'SYSTEM' },
): Promise<{ refundsCreated: number; status: $Enums.BatchStatus }> {
  const now = ctx.now();
  return inTx(ctx.db, async (tx) => {
    const batch = await lockBatch(tx, batchId);
    const shipped = await tx.preorder.count({ where: { batchId, status: { in: ['SHIPPED', 'DELIVERY_EXCEPTION', 'DELIVERED', 'COMPLETED'] } } });
    if (batch.status !== 'CANCELLED' && batch.status !== 'REFUNDING') {
      if (!['LIVE', 'PAUSED', 'CLOSING', 'FUNDED', 'IN_PRODUCTION'].includes(batch.status)) {
        throw conflict('This batch can no longer be cancelled.', { status: batch.status });
      }
      if (shipped > 0) throw conflict('Some orders have already shipped; refund unshipped orders individually.');
      const inFlight = await tx.payout.count({ where: { batchId, status: { in: ['APPROVED', 'RELEASING'] } } });
      if (inFlight > 0) throw conflict('A payout release is in progress for this batch.');
      await tx.payout.updateMany({ where: { batchId, status: { in: ['SCHEDULED', 'AWAITING_APPROVAL'] } }, data: { status: 'CANCELLED', failureReason: 'Batch cancelled' } });
      await transitionBatch(tx, batch, 'CANCELLED', { cancelledAt: now, cancelReason: input.reason.slice(0, 500), cancelledById: actor.userId });
      const totals = await committedTotals(tx, batchId);
      await appendOutbox(tx, { eventType: 'batch.cancelled', aggregateId: batchId, payload: { batchId, committedCapitalMinor: Number(totals.capital), preorderCount: totals.count } });
    }
    await expireAwaiting(tx, batchId, now);
    const paid = await tx.preorder.count({ where: { batchId, status: { in: ['CONFIRMED', 'LOCKED', 'REFUNDING'] } } });
    if (batch.status === 'CANCELLED' && paid > 0) await transitionBatch(tx, batch, 'REFUNDING');
    const initiatedBy = input.initiatedBy === 'ADMIN' && actor.userId ? `ADMIN:${actor.userId}` : input.initiatedBy;
    const refundsCreated = batch.status === 'REFUNDING' ? await refundAllPaidPreorders(tx, batch, { reason: 'BATCH_CANCELLED', initiatedBy, now, cancelReason: input.reason }) : 0;
    await audit(tx, actor, { organisationId: batch.organisationId, action: 'batch.cancelled_with_refunds', resourceType: 'Batch', resourceId: batchId, reason: input.reason, metadata: { refundsCreated } });
    await settleRefundingBatchIfDone(tx, batch, now);
    return { refundsCreated, status: batch.status };
  });
}

/**
 * A batch failed outside the close evaluator (the moderation console's force-fail sets FAILED
 * and emits `batch.failed`): FAILED → REFUNDING with full refunds for every paid pre-order.
 * Idempotent: re-running (or the evaluator's own `batch.failed`) only fills in missing refunds.
 */
export async function refundFailedBatch(
  ctx: MoneyContext,
  actor: MoneyActor,
  batchId: string,
  reason = 'Batch failed',
): Promise<{ refundsCreated: number; status: $Enums.BatchStatus }> {
  const now = ctx.now();
  return inTx(ctx.db, async (tx) => {
    const batch = await lockBatch(tx, batchId);
    if (batch.status !== 'FAILED' && batch.status !== 'REFUNDING') return { refundsCreated: 0, status: batch.status };
    await expireAwaiting(tx, batchId, now);
    const paid = await tx.preorder.count({ where: { batchId, status: { in: ['CONFIRMED', 'LOCKED', 'REFUNDING'] } } });
    if (batch.status === 'FAILED' && paid > 0) await transitionBatch(tx, batch, 'REFUNDING');
    const refundsCreated = batch.status === 'REFUNDING' ? await refundAllPaidPreorders(tx, batch, { reason: 'BATCH_FAILED', initiatedBy: 'SYSTEM', now, cancelReason: reason }) : 0;
    if (refundsCreated > 0) {
      await audit(tx, actor, { organisationId: batch.organisationId, action: 'batch.failed_refunds_started', resourceType: 'Batch', resourceId: batchId, reason, metadata: { refundsCreated } });
    }
    await settleRefundingBatchIfDone(tx, batch, now);
    return { refundsCreated, status: batch.status };
  });
}

/**
 * DB-driven safety net for decisions taken outside the money engine (catalog cancellations,
 * moderation force-fail): CANCELLED / FAILED / REFUNDING batches that still hold paid pre-orders.
 */
export async function sweepCancelledBatches(ctx: MoneyContext): Promise<number> {
  const rows = await ctx.db.batch.findMany({
    where: { status: { in: ['CANCELLED', 'FAILED', 'REFUNDING'] }, preorders: { some: { status: { in: ['CONFIRMED', 'LOCKED'] } } } },
    select: { id: true, status: true, cancelledAt: true },
    take: 50,
  });
  for (const row of rows) {
    const actor = systemActor(`refund-sweep:${row.id}`);
    if (row.status === 'FAILED' || (row.status === 'REFUNDING' && !row.cancelledAt)) await refundFailedBatch(ctx, actor, row.id);
    else await cancelBatchWithRefunds(ctx, actor, row.id, { reason: 'Batch cancelled', initiatedBy: 'SYSTEM' });
  }
  return rows.length;
}

/**
 * Seller confirms production start (FUNDED → IN_PRODUCTION). Tranche A may only execute while
 * FUNDED (I-6), so a pending advance request blocks the move until it is released or withdrawn.
 * `organisationId` scopes the call to the seller's own batch (404 otherwise).
 */
export async function startProduction(
  ctx: MoneyContext,
  actor: MoneyActor,
  batchId: string,
  input: { organisationId?: string; note?: string; evidenceAssetIds?: string[] } = {},
): Promise<void> {
  const now = ctx.now();
  await inTx(ctx.db, async (tx) => {
    const batch = await lockBatch(tx, batchId);
    if (input.organisationId && batch.organisationId !== input.organisationId) throw notFound('Batch');
    if (batch.status !== 'FUNDED') throw conflict('Production can start once the batch is funded.', { status: batch.status });
    const pendingAdvance = await tx.payout.count({ where: { batchId, type: 'PRODUCTION_ADVANCE', status: { in: ['SCHEDULED', 'AWAITING_APPROVAL', 'APPROVED', 'RELEASING', 'FAILED'] } } });
    if (pendingAdvance > 0) throw conflict('Release or withdraw the production advance before starting production.');
    await transitionBatch(tx, batch, 'IN_PRODUCTION', { productionStartedAt: now });
    await appendOutbox(tx, { eventType: 'batch.production_started', aggregateId: batchId, payload: { batchId } });
    await audit(tx, actor, {
      organisationId: batch.organisationId,
      action: 'batch.production_started',
      resourceType: 'Batch',
      resourceId: batchId,
      metadata: { note: input.note?.slice(0, 1000) ?? null, evidenceAssetIds: input.evidenceAssetIds ?? [] },
    });
  });
}

/**
 * Non-delivery path (§7.4): a batch past the `dispatchDeadlineAt` of its current PUBLISHED terms
 * (an accepted delay moves it) with paid orders still unshipped. Releases freeze (`riskHold`) and
 * the batch is flagged once per terms version for staff review; staff then cancel it, which
 * refunds every unshipped order from the money still on hold.
 */
export async function flagMissedDispatchDeadlines(ctx: MoneyContext): Promise<number> {
  const now = ctx.now();
  const late = await ctx.db.batch.findMany({
    where: {
      status: { in: ['FUNDED', 'IN_PRODUCTION', 'DISPATCHING'] },
      currentTerms: { dispatchDeadlineAt: { lte: now } },
      preorders: { some: { status: { in: ['CONFIRMED', 'LOCKED'] } } },
    },
    select: { id: true },
    take: 200,
  });
  let flagged = 0;
  for (const row of late) {
    const created = await inTx(ctx.db, async (tx) => {
      const batch = await lockBatch(tx, row.id);
      const marker = await tx.auditLog.findFirst({
        where: { resourceType: 'Batch', resourceId: row.id, action: 'batch.dispatch_deadline_missed', metadata: { path: ['termsVersionId'], equals: batch.currentTerms.id } },
      });
      if (marker) return false;
      const unshipped = await tx.preorder.count({ where: { batchId: row.id, status: { in: ['CONFIRMED', 'LOCKED'] } } });
      if (!batch.riskHold) await tx.batch.update({ where: { id: row.id }, data: { riskHold: true } });
      await audit(tx, systemActor(`dispatch-deadline:${row.id}`), {
        organisationId: batch.organisationId,
        action: 'batch.dispatch_deadline_missed',
        resourceType: 'Batch',
        resourceId: row.id,
        reason: 'Dispatch deadline passed with orders unshipped; staff review required',
        metadata: { termsVersionId: batch.currentTerms.id, dispatchDeadlineAt: batch.currentTerms.dispatchDeadlineAt.toISOString(), unshipped, status: batch.status },
      });
      return true;
    });
    if (created) flagged += 1;
  }
  return flagged;
}

/**
 * Holding-bound watchdog (P-5): planned ≤ 90 / hard ≤ 120 days from the first capture (env).
 * Warns once at the planned bound and forces refunds before the hard ceiling. Anchored on the
 * first payment, not on the terms: an amendment cannot extend the statutory ceiling (catalog
 * rejects amendments whose dates would cross it).
 */
export async function enforceHoldingBounds(ctx: MoneyContext): Promise<{ warned: number; enforced: number }> {
  const now = ctx.now();
  const batches = await ctx.db.batch.findMany({ where: { status: { in: ['FUNDED', 'IN_PRODUCTION', 'DISPATCHING'] } }, select: { id: true, status: true, organisationId: true } });
  let warned = 0;
  let enforced = 0;
  for (const b of batches) {
    const first = await ctx.db.payment.aggregate({ where: { preorder: { batchId: b.id }, capturedAt: { not: null }, NOT: { idempotencyKey: { startsWith: 'late:' } } }, _min: { capturedAt: true } });
    const firstCapture = first._min.capturedAt;
    if (!firstCapture) continue;
    const hardDeadline = addDays(firstCapture, ctx.config.holdingHardMaxDays - 1);
    const plannedDeadline = addDays(firstCapture, ctx.config.holdingPlannedMaxDays);
    const actor = systemActor(`holding-bound:${b.id}`);
    if (now >= hardDeadline) {
      if (b.status === 'DISPATCHING') {
        await inTx(ctx.db, async (tx) => {
          const batch = await lockBatch(tx, b.id);
          const unshipped = await tx.preorder.findMany({ where: { batchId: b.id, status: { in: ['CONFIRMED', 'LOCKED'] } } });
          for (const preorder of unshipped) await refundPreorderInTx(tx, preorder, { reason: 'DISPATCH_DEADLINE_MISSED', initiatedBy: 'SYSTEM', now, cancelReason: 'Not dispatched within the holding limit' });
          await audit(tx, actor, { organisationId: batch.organisationId, action: 'batch.holding_bound_enforced', resourceType: 'Batch', resourceId: b.id, metadata: { refunded: unshipped.length } });
        });
      } else if (b.status === 'IN_PRODUCTION') {
        await inTx(ctx.db, async (tx) => {
          const batch = await lockBatch(tx, b.id);
          await transitionBatch(tx, batch, 'REFUNDING');
          await refundAllPaidPreorders(tx, batch, { reason: 'DISPATCH_DEADLINE_MISSED', initiatedBy: 'SYSTEM', now, cancelReason: 'Not dispatched within the holding limit' });
          await audit(tx, actor, { organisationId: batch.organisationId, action: 'batch.holding_bound_enforced', resourceType: 'Batch', resourceId: b.id });
          await settleRefundingBatchIfDone(tx, batch, now);
        });
      } else {
        await cancelBatchWithRefunds(ctx, actor, b.id, { reason: 'Not dispatched within the holding limit', initiatedBy: 'SYSTEM' });
      }
      enforced += 1;
    } else if (now >= plannedDeadline) {
      const already = await ctx.db.auditLog.findFirst({ where: { resourceType: 'Batch', resourceId: b.id, action: 'batch.holding_bound_warning' } });
      if (!already) {
        await inTx(ctx.db, (tx) =>
          audit(tx, actor, {
            organisationId: b.organisationId,
            action: 'batch.holding_bound_warning',
            resourceType: 'Batch',
            resourceId: b.id,
            metadata: { firstCaptureAt: firstCapture.toISOString(), hardDeadline: hardDeadline.toISOString() },
          }),
        );
        warned += 1;
      }
    }
  }
  return { warned, enforced };
}

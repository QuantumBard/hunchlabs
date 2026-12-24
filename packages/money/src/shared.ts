import type { $Enums, Prisma } from '@hunchlabs/database';
import { BATCH_PROGRESS_MILESTONES } from '@hunchlabs/contracts';
import {
  assertBatchTransition,
  assertPaymentTransition,
  assertPayoutTransition,
  assertPreorderTransition,
  assertRefundTransition,
  assertShipmentTransition,
  fundingProgressBps,
  isProgressPublic,
} from '@hunchlabs/domain';
import { lockRow, type MoneyTx } from './db.js';
import { conflict, notFound } from './errors.js';
import { appendOutbox } from './outbox.js';

export type BatchStatus = $Enums.BatchStatus;
export type PreorderStatus = $Enums.PreorderStatus;

/**
 * Optimistic, state-machine-checked status updates: the row only changes if it is still in
 * the expected `from` state, so two workers racing on the same row cannot both apply a
 * transition (the loser gets a CONFLICT and its transaction rolls back).
 */
async function guardedUpdate(
  count: Promise<{ count: number }>,
  what: string,
  id: string,
  from: string,
  to: string,
): Promise<void> {
  const result = await count;
  if (result.count !== 1) throw conflict(`${what} ${id} changed concurrently (expected ${from} before ${to}).`);
}

export async function transitionBatch(
  tx: MoneyTx,
  batch: { id: string; status: BatchStatus },
  to: BatchStatus,
  data: Prisma.BatchUncheckedUpdateManyInput = {},
): Promise<void> {
  assertBatchTransition(batch.status, to);
  await guardedUpdate(tx.batch.updateMany({ where: { id: batch.id, status: batch.status }, data: { ...data, status: to } }), 'Batch', batch.id, batch.status, to);
  batch.status = to;
}

export async function transitionPreorder(
  tx: MoneyTx,
  preorder: { id: string; status: PreorderStatus },
  to: PreorderStatus,
  data: Prisma.PreorderUncheckedUpdateManyInput = {},
): Promise<void> {
  assertPreorderTransition(preorder.status, to);
  await guardedUpdate(
    tx.preorder.updateMany({ where: { id: preorder.id, status: preorder.status }, data: { ...data, status: to } }),
    'Pre-order',
    preorder.id,
    preorder.status,
    to,
  );
  preorder.status = to;
}

export async function transitionPayment(
  tx: MoneyTx,
  payment: { id: string; status: $Enums.PaymentStatus },
  to: $Enums.PaymentStatus,
  data: Prisma.PaymentUncheckedUpdateManyInput = {},
): Promise<void> {
  if (payment.status !== to) assertPaymentTransition(payment.status, to);
  await guardedUpdate(
    tx.payment.updateMany({ where: { id: payment.id, status: payment.status }, data: { ...data, status: to } }),
    'Payment',
    payment.id,
    payment.status,
    to,
  );
  payment.status = to;
}

export async function transitionRefund(
  tx: MoneyTx,
  refund: { id: string; status: $Enums.RefundStatus },
  to: $Enums.RefundStatus,
  data: Prisma.RefundUncheckedUpdateManyInput = {},
): Promise<void> {
  assertRefundTransition(refund.status, to);
  await guardedUpdate(
    tx.refund.updateMany({ where: { id: refund.id, status: refund.status }, data: { ...data, status: to } }),
    'Refund',
    refund.id,
    refund.status,
    to,
  );
  refund.status = to;
}

export async function transitionPayout(
  tx: MoneyTx,
  payout: { id: string; status: $Enums.PayoutStatus },
  to: $Enums.PayoutStatus,
  data: Prisma.PayoutUncheckedUpdateManyInput = {},
): Promise<void> {
  assertPayoutTransition(payout.status, to);
  await guardedUpdate(
    tx.payout.updateMany({ where: { id: payout.id, status: payout.status }, data: { ...data, status: to } }),
    'Payout',
    payout.id,
    payout.status,
    to,
  );
  payout.status = to;
}

export async function transitionShipment(
  tx: MoneyTx,
  shipment: { id: string; status: $Enums.ShipmentStatus },
  to: $Enums.ShipmentStatus,
  data: Prisma.ShipmentUncheckedUpdateManyInput = {},
): Promise<void> {
  assertShipmentTransition(shipment.status, to);
  await guardedUpdate(
    tx.shipment.updateMany({ where: { id: shipment.id, status: shipment.status }, data: { ...data, status: to } }),
    'Shipment',
    shipment.id,
    shipment.status,
    to,
  );
  shipment.status = to;
}

const batchWithTerms = { currentTerms: true } satisfies Prisma.BatchInclude;
export type BatchWithTerms = Prisma.BatchGetPayload<{ include: typeof batchWithTerms }>;
export type BatchTerms = NonNullable<BatchWithTerms['currentTerms']>;

/** Locks the batch row (`FOR UPDATE`) and loads it with its current terms. Lock order: batch → pre-order → payment. */
export async function lockBatch(tx: MoneyTx, batchId: string): Promise<BatchWithTerms & { currentTerms: BatchTerms }> {
  if (!(await lockRow(tx, 'batches', batchId))) throw notFound('Batch');
  const batch = await tx.batch.findUniqueOrThrow({ where: { id: batchId }, include: batchWithTerms });
  if (!batch.currentTerms) throw conflict('The batch has no published terms.');
  return batch as BatchWithTerms & { currentTerms: BatchTerms };
}

export async function loadBatch(tx: MoneyTx, batchId: string): Promise<BatchWithTerms & { currentTerms: BatchTerms }> {
  const batch = await tx.batch.findUnique({ where: { id: batchId }, include: batchWithTerms });
  if (!batch) throw notFound('Batch');
  if (!batch.currentTerms) throw conflict('The batch has no published terms.');
  return batch as BatchWithTerms & { currentTerms: BatchTerms };
}

/** closeAt = min(cutoff, scheduled early close) (Plan 02 §5.4). */
export function closeAtOf(batch: { scheduledCloseAt: Date | null }, terms: { cutoffAt: Date }): Date {
  if (batch.scheduledCloseAt && batch.scheduledCloseAt.getTime() < terms.cutoffAt.getTime()) return batch.scheduledCloseAt;
  return terms.cutoffAt;
}

/**
 * Moves a confirmed, CLEAR pre-order from reserved into committed counters and emits progress
 * milestones / threshold / public-progress markers (I-3, Plan 03 D11). Caller holds the batch lock.
 */
export async function commitPreorderToBatch(
  tx: MoneyTx,
  batch: BatchWithTerms & { currentTerms: BatchTerms },
  preorder: { units: number; itemsSubtotalMinor: bigint },
  options: { fromReserved: boolean; now: Date },
): Promise<void> {
  const before = batch.committedCapitalMinor;
  const after = before + preorder.itemsSubtotalMinor;
  await tx.batch.update({
    where: { id: batch.id },
    data: {
      ...(options.fromReserved ? { reservedUnits: { decrement: preorder.units } } : {}),
      committedUnits: { increment: preorder.units },
      committedCapitalMinor: { increment: preorder.itemsSubtotalMinor },
      confirmedPreorderCount: { increment: 1 },
    },
  });
  batch.committedCapitalMinor = after;
  batch.committedUnits += preorder.units;
  batch.confirmedPreorderCount += 1;
  if (options.fromReserved) batch.reservedUnits -= preorder.units;

  const target = batch.currentTerms.targetCapitalMinor;
  const beforeBps = fundingProgressBps(before, target);
  const afterBps = fundingProgressBps(after, target);
  for (const pct of BATCH_PROGRESS_MILESTONES) {
    const milestoneBps = pct * 100;
    if (beforeBps < milestoneBps && afterBps >= milestoneBps) {
      await appendOutbox(tx, {
        eventType: 'batch.progress_milestone',
        aggregateId: batch.id,
        payload: { batchId: batch.id, pct, committedCapitalMinor: Number(after) },
      });
    }
  }
  if (afterBps >= 10_000 && !batch.thresholdReachedAt) {
    await tx.batch.update({ where: { id: batch.id }, data: { thresholdReachedAt: options.now } });
    batch.thresholdReachedAt = options.now;
    await appendOutbox(tx, { eventType: 'batch.threshold_reached', aggregateId: batch.id, payload: { batchId: batch.id } });
  }
  if (!batch.progressPublicAt) {
    const buyerCount = await countCommittedBuyers(tx, batch.id);
    if (isProgressPublic({ committedCapitalMinor: after, targetCapitalMinor: target, buyerCount })) {
      await tx.batch.update({ where: { id: batch.id }, data: { progressPublicAt: options.now } });
      batch.progressPublicAt = options.now;
    }
  }
}

/** Reverses {@link commitPreorderToBatch} when a counted pre-order leaves the batch (refund/void). */
export async function uncommitPreorderFromBatch(
  tx: MoneyTx,
  batchId: string,
  preorder: { units: number; itemsSubtotalMinor: bigint },
): Promise<void> {
  await tx.batch.update({
    where: { id: batchId },
    data: {
      committedUnits: { decrement: preorder.units },
      committedCapitalMinor: { decrement: preorder.itemsSubtotalMinor },
      confirmedPreorderCount: { decrement: 1 },
    },
  });
}

export async function releaseReservedUnits(tx: MoneyTx, batchId: string, units: number): Promise<void> {
  await tx.batch.update({ where: { id: batchId }, data: { reservedUnits: { decrement: units } } });
}

export const COUNTING_STATUSES: PreorderStatus[] = ['CONFIRMED', 'LOCKED', 'SHIPPED', 'DELIVERY_EXCEPTION', 'DELIVERED', 'COMPLETED'];
export const AWAITING_PAYMENT_STATUSES: PreorderStatus[] = ['PENDING_PAYMENT', 'PAYMENT_FAILED'];

export async function countCommittedBuyers(tx: MoneyTx, batchId: string): Promise<number> {
  const rows = await tx.preorder.findMany({
    where: { batchId, status: { in: COUNTING_STATUSES }, riskStatus: 'CLEAR' },
    distinct: ['buyerUserId'],
    select: { buyerUserId: true },
  });
  return rows.length;
}

/** `true` when the pre-order counts toward committed capital right now. */
export function isCounted(preorder: { status: PreorderStatus; riskStatus: $Enums.PreorderRiskStatus }): boolean {
  return COUNTING_STATUSES.includes(preorder.status) && preorder.riskStatus === 'CLEAR';
}

import type { $Enums, Prisma } from '@hunchlabs/database';

import { audit, systemActor } from '../audit.js';
import type { MoneyContext } from '../context.js';
import { inTx, lockRow, type MoneyTx } from '../db.js';
import { MoneyError } from '../errors.js';
import { captureJournal, gatewayFeeJournal } from '../ledger/journals.js';
import { postJournal } from '../ledger/posting.js';
import { appendOutbox } from '../outbox.js';
import type { ProviderPayment, ProviderTransfer } from '../provider/port.js';
import { createRefundInTx } from '../refunds/service.js';
import { assessPreorderRisk } from '../risk/service.js';
import {
  AWAITING_PAYMENT_STATUSES,
  closeAtOf,
  commitPreorderToBatch,
  COUNTING_STATUSES,
  lockBatch,
  transitionPayment,
  transitionPreorder,
} from '../shared.js';
import { addMinutes } from '../util.js';

const ACCEPTING_BATCH_STATUSES: $Enums.BatchStatus[] = ['LIVE', 'PAUSED', 'CLOSING'];
const KIND_BY_TRANCHE: Record<'A' | 'B' | 'C', $Enums.TransferKind> = { A: 'ADVANCE', B: 'MAIN', C: 'HOLDBACK' };

export type CaptureOutcome = 'CONFIRMED' | 'LATE_REFUND' | 'ALREADY_APPLIED';

/** Retryable "not yet" error: the event is retried by the sweeper (e.g. our checkout row is not committed yet). */
export class NotReadyError extends MoneyError {
  constructor(message: string) {
    super('CONFLICT', 409, message, null, true);
  }
}

export function transferStatusFromProvider(t: ProviderTransfer): $Enums.TransferStatus {
  switch (t.status) {
    case 'reversed':
      return 'REVERSED';
    case 'partially_reversed':
      return 'PARTIALLY_REVERSED';
    case 'failed':
      return 'FAILED';
    case 'settled':
      return 'SETTLED';
    default:
      return t.onHold ? 'ON_HOLD' : 'RELEASED';
  }
}

/** Upserts our mirror of the provider's on-hold transfers for a captured payment. */
export async function recordTransfers(
  ctx: MoneyContext,
  tx: MoneyTx,
  payment: { id: string; organisationId: string },
  batchId: string,
  transfers: readonly ProviderTransfer[],
): Promise<void> {
  for (const transfer of transfers) {
    const linked = await tx.providerLinkedAccount.findFirst({
      where: { provider: ctx.provider.name, providerAccountId: transfer.linkedAccountRef },
      select: { id: true, organisationId: true },
    });
    if (!linked || linked.organisationId !== payment.organisationId) {
      throw new MoneyError('CONFLICT', 409, `Transfer ${transfer.providerTransferId} targets an unknown linked account.`, null, false);
    }
    const kind = KIND_BY_TRANCHE[transfer.tranche ?? 'B'];
    const exists = await tx.providerTransfer.findUnique({ where: { providerTransferId: transfer.providerTransferId }, select: { id: true } });
    if (exists) continue;
    await tx.providerTransfer.create({
      data: {
        paymentId: payment.id,
        batchId,
        organisationId: payment.organisationId,
        linkedAccountId: linked.id,
        providerTransferId: transfer.providerTransferId,
        kind,
        amountMinor: transfer.amountMinor,
        reversedMinor: transfer.amountReversedMinor,
        onHold: transfer.onHold,
        status: transferStatusFromProvider(transfer),
        ...(transfer.settlementId ? { settlementId: transfer.settlementId } : {}),
      },
    });
  }
}

/**
 * Applies a provider-confirmed capture (Plan 02 §5.3, §6.3). Never trusts the client: callers
 * pass entities fetched from the provider API. Idempotent and order-tolerant: a replayed or
 * out-of-order event finds the payment already CAPTURED and only fills gaps.
 *
 * Accepted when the pre-order still holds its reservation (PENDING_PAYMENT / PAYMENT_FAILED), the
 * batch still takes payments and the capture is within closeAt + grace. Anything else (expired
 * reservation, batch closed, second payment on the same order) is booked on its own `late:`
 * Payment row and refunded with reason LATE_PAYMENT_CAPTURE — the pre-order is never revived.
 */
export async function applyCapture(
  ctx: MoneyContext,
  input: { providerPayment: ProviderPayment; transfers: readonly ProviderTransfer[]; requestId: string },
): Promise<CaptureOutcome> {
  const { providerPayment } = input;
  if (providerPayment.status !== 'captured' && providerPayment.status !== 'refunded') {
    throw new MoneyError('CONFLICT', 409, `Payment ${providerPayment.providerPaymentId} is not captured.`, null, false);
  }
  if (!providerPayment.providerOrderId) throw new MoneyError('CONFLICT', 409, 'The captured payment has no order.', null, false);
  const head = await ctx.db.payment.findFirst({
    where: { provider: ctx.provider.name, providerOrderId: providerPayment.providerOrderId, NOT: { idempotencyKey: { startsWith: 'late:' } } },
    select: { id: true, preorderId: true, preorder: { select: { batchId: true } } },
  });
  if (!head?.preorder) throw new NotReadyError(`No checkout is known for order ${providerPayment.providerOrderId} yet.`);
  const batchId = head.preorder.batchId;
  const now = ctx.now();

  return inTx(ctx.db, async (tx) => {
    const batch = await lockBatch(tx, batchId);
    await lockRow(tx, 'preorders', head.preorderId as string);
    await lockRow(tx, 'payments', head.id);
    const already = await tx.payment.findFirst({
      where: { provider: ctx.provider.name, providerPaymentId: providerPayment.providerPaymentId },
      select: { id: true, organisationId: true },
    });
    if (already) {
      await recordTransfers(ctx, tx, already, batchId, input.transfers);
      return 'ALREADY_APPLIED';
    }
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: head.id } });
    const preorder = await tx.preorder.findUniqueOrThrow({ where: { id: head.preorderId as string }, include: { address: { select: { normalisedHash: true } } } });
    const capturedAt = providerPayment.capturedAt ?? now;
    const closeAt = closeAtOf(batch, batch.currentTerms);
    const graceEnds = addMinutes(closeAt, ctx.config.paymentGraceMinutes);
    const fingerprint = providerPayment.instrumentRef ? ctx.fingerprints.hash(providerPayment.instrumentRef) : null;
    const acceptable =
      (payment.status === 'CREATED' || payment.status === 'AUTHORIZED') &&
      AWAITING_PAYMENT_STATUSES.includes(preorder.status) &&
      ACCEPTING_BATCH_STATUSES.includes(batch.status) &&
      payment.createdAt.getTime() < closeAt.getTime() &&
      capturedAt.getTime() <= graceEnds.getTime() &&
      providerPayment.amountMinor === payment.amountMinor;

    if (!acceptable) {
      const late = await tx.payment.create({
        data: {
          purpose: 'PREORDER',
          organisationId: payment.organisationId,
          preorderId: preorder.id,
          provider: ctx.provider.name,
          providerOrderId: providerPayment.providerOrderId as string,
          providerPaymentId: providerPayment.providerPaymentId,
          method: providerPayment.method?.slice(0, 32) ?? null,
          instrumentFingerprint: fingerprint,
          amountMinor: providerPayment.amountMinor,
          currency: providerPayment.currency,
          status: 'CAPTURED',
          authorizedAt: capturedAt,
          capturedAt,
          idempotencyKey: `late:${ctx.provider.name}:${providerPayment.providerPaymentId}`.slice(0, 128),
        },
      });
      await postJournal(tx, captureJournal({ paymentId: late.id, amountMinor: late.amountMinor, batchId, organisationId: late.organisationId, preorderId: preorder.id, occurredAt: capturedAt }));
      await recordTransfers(ctx, tx, late, batchId, input.transfers);
      await createRefundInTx(tx, {
        preorderId: preorder.id,
        paymentId: late.id,
        reason: 'LATE_PAYMENT_CAPTURE',
        initiatedBy: 'SYSTEM',
        idempotencyKey: `refund:late:${late.id}`,
      });
      await audit(tx, systemActor(input.requestId), {
        organisationId: late.organisationId,
        action: 'payment.late_capture_refunded',
        resourceType: 'Payment',
        resourceId: late.id,
        metadata: { preorderStatus: preorder.status, batchStatus: batch.status, paymentStatus: payment.status },
      });
      return 'LATE_REFUND';
    }

    if (payment.status === 'CREATED') await transitionPayment(tx, payment, 'AUTHORIZED', { authorizedAt: capturedAt });
    await transitionPayment(tx, payment, 'CAPTURED', {
      capturedAt,
      providerPaymentId: providerPayment.providerPaymentId,
      method: providerPayment.method?.slice(0, 32) ?? null,
      instrumentFingerprint: fingerprint,
      failureCode: null,
      ...(providerPayment.feeMinor !== null ? { providerFeeMinor: providerPayment.feeMinor } : {}),
      ...(providerPayment.taxMinor !== null ? { providerTaxMinor: providerPayment.taxMinor } : {}),
    });
    if (preorder.status === 'PAYMENT_FAILED') await transitionPreorder(tx, preorder, 'PENDING_PAYMENT');
    await transitionPreorder(tx, preorder, 'CONFIRMED', { paidMinor: payment.amountMinor, confirmedAt: capturedAt });
    await postJournal(tx, captureJournal({ paymentId: payment.id, amountMinor: payment.amountMinor, batchId, organisationId: payment.organisationId, preorderId: preorder.id, occurredAt: capturedAt }));
    if (providerPayment.feeMinor !== null && providerPayment.feeMinor + (providerPayment.taxMinor ?? 0n) > 0n) {
      await postJournal(
        tx,
        gatewayFeeJournal({ paymentId: payment.id, feeMinor: providerPayment.feeMinor, taxMinor: providerPayment.taxMinor ?? 0n, batchId, organisationId: payment.organisationId, occurredAt: capturedAt }),
      );
    }
    await recordTransfers(ctx, tx, payment, batchId, input.transfers);

    const risk = await assessPreorderRisk(ctx, tx, {
      preorderId: preorder.id,
      batchId,
      organisationId: payment.organisationId,
      buyerUserId: preorder.buyerUserId,
      addressHash: preorder.address?.normalisedHash ?? null,
      instrumentFingerprint: fingerprint,
      now,
    });
    if (risk.held) {
      await tx.preorder.update({ where: { id: preorder.id }, data: { riskStatus: 'HELD' } });
    } else {
      await commitPreorderToBatch(tx, batch, preorder, { fromReserved: true, now });
    }
    const earlier = await tx.preorder.count({
      where: { buyerUserId: preorder.buyerUserId, id: { not: preorder.id }, status: { in: [...COUNTING_STATUSES, 'REFUNDING', 'REFUNDED', 'PARTIALLY_REFUNDED'] } },
    });
    await appendOutbox(tx, {
      eventType: 'preorder.confirmed',
      aggregateId: preorder.id,
      payload: {
        preorderId: preorder.id,
        batchId,
        buyerUserId: preorder.buyerUserId,
        itemsSubtotalMinor: Number(preorder.itemsSubtotalMinor),
        units: preorder.units,
        attribution: attributionTouchOrNull(preorder.attribution),
        isFirstPreorderForBuyer: earlier === 0,
      },
    });
    await audit(tx, systemActor(input.requestId), {
      organisationId: payment.organisationId,
      action: 'preorder.confirmed',
      resourceType: 'Preorder',
      resourceId: preorder.id,
      metadata: { paymentId: payment.id, riskHeld: risk.held, signals: risk.signals.map((s) => s.code) },
    });
    return 'CONFIRMED';
  });
}

/** The stored attribution snapshot is a validated touch at checkout; anything else maps to null. */
function attributionTouchOrNull(value: Prisma.JsonValue): Record<string, string> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length === 0) return null;
  return value as Record<string, string>;
}

/** `payment.failed` for one attempt: the reservation stays valid, the buyer may retry (PAYMENT_FAILED → PENDING_PAYMENT). */
export async function applyPaymentFailure(ctx: MoneyContext, input: { providerOrderId: string; failureCode: string | null; method: string | null; requestId: string }): Promise<boolean> {
  const head = await ctx.db.payment.findFirst({
    where: { provider: ctx.provider.name, providerOrderId: input.providerOrderId, NOT: { idempotencyKey: { startsWith: 'late:' } } },
    select: { id: true, preorderId: true, preorder: { select: { batchId: true } } },
  });
  if (!head?.preorder) throw new NotReadyError(`No checkout is known for order ${input.providerOrderId} yet.`);
  return inTx(ctx.db, async (tx) => {
    await lockRow(tx, 'batches', head.preorder?.batchId as string);
    await lockRow(tx, 'preorders', head.preorderId as string);
    await lockRow(tx, 'payments', head.id);
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: head.id } });
    const preorder = await tx.preorder.findUniqueOrThrow({ where: { id: head.preorderId as string } });
    if (payment.status !== 'CREATED' && payment.status !== 'AUTHORIZED') return false;
    await tx.payment.update({ where: { id: payment.id }, data: { failureCode: (input.failureCode ?? 'PAYMENT_FAILED').slice(0, 64), method: input.method?.slice(0, 32) ?? payment.method } });
    if (preorder.status === 'PENDING_PAYMENT') await transitionPreorder(tx, preorder, 'PAYMENT_FAILED');
    return true;
  });
}

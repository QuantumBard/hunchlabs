import type { Prisma } from '@hunchlabs/database';

import { audit, type MoneyActor, systemActor } from '../audit.js';
import type { MoneyContext } from '../context.js';
import { inTx, lockRow } from '../db.js';
import { conflict, MoneyError, notFound } from '../errors.js';
import { chargebackLossJournal, chargebackRecoveryJournals } from '../ledger/journals.js';
import { postJournals, postJournal } from '../ledger/posting.js';
import type { ParsedPaymentEvent } from '../provider/port.js';
import { reverseHeldTransfers, settleRefundingBatchIfDone } from '../refunds/service.js';
import { isCounted, transitionPayment, transitionPreorder, transitionRefund, uncommitPreorderFromBatch } from '../shared.js';
import { addDays } from '../util.js';

class ChargebackNotReady extends MoneyError {
  constructor(message: string) {
    super('CONFLICT', 409, message, null, true);
  }
}

/**
 * `dispute.created` (Plan 02 §8.4): open a Chargeback, mark the payment DISPUTED (which freezes
 * the refund path for it), and assemble the evidence pack (ids, amounts, terms checksum,
 * shipment trail — no buyer contact data) into the audit log for Finance to submit.
 */
export async function handleDisputeCreated(ctx: MoneyContext, event: ParsedPaymentEvent, requestId: string): Promise<string | null> {
  if (!event.providerDisputeId || !event.providerPaymentId) return null;
  const payment = await ctx.db.payment.findFirst({ where: { provider: ctx.provider.name, providerPaymentId: event.providerPaymentId } });
  if (!payment) throw new ChargebackNotReady('Disputed payment is not known yet.');
  return inTx(ctx.db, async (tx) => {
    const existing = await tx.chargeback.findUnique({ where: { providerDisputeId: event.providerDisputeId as string } });
    if (existing) return existing.id;
    await lockRow(tx, 'payments', payment.id);
    const fresh = await tx.payment.findUniqueOrThrow({ where: { id: payment.id } });
    const chargeback = await tx.chargeback.create({
      data: {
        paymentId: payment.id,
        preorderId: payment.preorderId,
        organisationId: payment.organisationId,
        providerDisputeId: event.providerDisputeId as string,
        reasonCode: (event.disputeReasonCode ?? 'unknown').slice(0, 64),
        amountMinor: event.amountMinor ?? payment.amountMinor,
        currency: payment.currency,
        status: 'OPEN',
        respondBy: event.disputeRespondBy ?? addDays(ctx.now(), 3),
      },
    });
    if (fresh.status === 'CAPTURED' || fresh.status === 'PARTIALLY_REFUNDED') await transitionPayment(tx, fresh, 'DISPUTED');
    const evidence = payment.preorderId ? await buildEvidencePack(tx, payment.preorderId) : {};
    await audit(tx, systemActor(requestId), {
      organisationId: payment.organisationId,
      action: 'chargeback.evidence_pack',
      resourceType: 'Chargeback',
      resourceId: chargeback.id,
      metadata: { paymentId: payment.id, providerDisputeId: chargeback.providerDisputeId, evidence },
    });
    return chargeback.id;
  });
}

async function buildEvidencePack(tx: Prisma.TransactionClient, preorderId: string): Promise<Record<string, unknown>> {
  const preorder = await tx.preorder.findUniqueOrThrow({
    where: { id: preorderId },
    include: { shipment: { include: { events: { orderBy: { occurredAt: 'asc' } } } }, batch: { select: { publicCode: true, number: true, status: true } }, items: true },
  });
  const grievances = await tx.grievance.count({ where: { preorderId } });
  return {
    preorderNumber: preorder.number,
    status: preorder.status,
    totalMinor: Number(preorder.totalMinor),
    termsChecksumSha256: preorder.termsChecksumSha256,
    confirmedAt: preorder.confirmedAt?.toISOString() ?? null,
    batch: { publicCode: preorder.batch.publicCode, number: preorder.batch.number, status: preorder.batch.status },
    items: preorder.items.map((i) => ({ hsnCode: i.hsnCode, quantity: i.quantity, lineTotalMinor: Number(i.lineTotalMinor) })),
    shipment: preorder.shipment
      ? {
          carrier: preorder.shipment.carrier,
          awb: preorder.shipment.awb,
          status: preorder.shipment.status,
          handedOverAt: preorder.shipment.handedOverAt?.toISOString() ?? null,
          deliveredAt: preorder.shipment.deliveredAt?.toISOString() ?? null,
          podAssetId: preorder.shipment.podAssetId,
          events: preorder.shipment.events.map((e) => ({ status: e.status, at: e.occurredAt.toISOString(), source: e.source })),
        }
      : null,
    grievances,
  };
}

/**
 * `dispute.won` / `dispute.lost`. Won: the payment returns to CAPTURED and refunds unfreeze.
 * Lost: the PA debits HunchLabs (CHARGEBACK journal); money still on hold for the pre-order is
 * pulled back from the seller's transfers and offsets the loss, and an unshipped pre-order leaves
 * the batch as refunded through the card network.
 */
export async function handleDisputeResolved(ctx: MoneyContext, event: ParsedPaymentEvent, outcome: 'WON' | 'LOST', requestId: string): Promise<string | null> {
  if (!event.providerDisputeId) return null;
  const chargeback = await ctx.db.chargeback.findUnique({ where: { providerDisputeId: event.providerDisputeId } });
  if (!chargeback) throw new ChargebackNotReady('Chargeback for this dispute is not known yet.');
  const now = ctx.now();
  const payment = await ctx.db.payment.findUniqueOrThrow({ where: { id: chargeback.paymentId }, include: { preorder: { select: { batchId: true } } } });
  const batchId = payment.preorder?.batchId ?? null;

  // ACCEPTED (Finance conceded) is still unbooked until the PA reports the outcome; `resolvedAt` marks the booking.
  const booked = (c: { status: string; resolvedAt: Date | null }) => c.resolvedAt !== null || c.status === 'WON' || c.status === 'LOST';
  if (!booked(chargeback)) {
    await inTx(ctx.db, async (tx) => {
      await lockRow(tx, 'chargebacks', chargeback.id);
      const fresh = await tx.chargeback.findUniqueOrThrow({ where: { id: chargeback.id } });
      if (booked(fresh)) return;
      const snapshot = await tx.providerTransfer.findMany({ where: { paymentId: payment.id }, select: { id: true, reversedMinor: true, onHold: true } });
      const status = fresh.status === 'ACCEPTED' && outcome === 'LOST' ? 'ACCEPTED' : outcome;
      await tx.chargeback.update({ where: { id: chargeback.id }, data: { status, resolvedAt: now } });
      const p = await tx.payment.findUniqueOrThrow({ where: { id: payment.id } });
      if (outcome === 'WON') {
        if (p.status === 'DISPUTED') await transitionPayment(tx, p, p.refundedMinor > 0n ? 'PARTIALLY_REFUNDED' : 'CAPTURED');
      } else if (batchId) {
        await postJournal(
          tx,
          chargebackLossJournal({ chargebackId: chargeback.id, amountMinor: chargeback.amountMinor, batchId, organisationId: chargeback.organisationId, preorderId: chargeback.preorderId, occurredAt: now }),
        );
      }
      await audit(tx, systemActor(requestId), {
        organisationId: chargeback.organisationId,
        action: outcome === 'WON' ? 'chargeback.won' : 'chargeback.lost',
        resourceType: 'Chargeback',
        resourceId: chargeback.id,
        metadata: { transferSnapshot: snapshot.map((s) => ({ id: s.id, reversedMinor: Number(s.reversedMinor), onHold: s.onHold })) },
      });
    });
  }
  if (outcome === 'LOST' && batchId) await recoverLostChargeback(ctx, chargeback.id, requestId);
  return chargeback.id;
}

async function recoverLostChargeback(ctx: MoneyContext, chargebackId: string, requestId: string): Promise<void> {
  const chargeback = await ctx.db.chargeback.findUniqueOrThrow({ where: { id: chargebackId } });
  const lostAudit = await ctx.db.auditLog.findFirst({ where: { resourceType: 'Chargeback', resourceId: chargebackId, action: 'chargeback.lost' } });
  const snapshot = new Map(
    (((lostAudit?.metadata as { transferSnapshot?: Array<{ id: string; reversedMinor: number; onHold: boolean }> } | null)?.transferSnapshot) ?? []).map((s) => [s.id, s]),
  );
  const transfers = await ctx.db.providerTransfer.findMany({ where: { paymentId: chargeback.paymentId } });
  let budget = chargeback.amountMinor;
  for (const transfer of transfers) {
    const before = snapshot.get(transfer.id);
    if (!before || !before.onHold) continue;
    const alreadyTaken = transfer.reversedMinor - BigInt(before.reversedMinor);
    budget -= alreadyTaken > 0n ? alreadyTaken : 0n;
  }
  // Money still on hold for the pre-order offsets the loss (fetch-then-act, crash-safe).
  if (budget > 0n && snapshot.size > 0) await reverseHeldTransfers(ctx, chargeback.paymentId, budget, `chargeback:${chargebackId}`);
  const after = await ctx.db.providerTransfer.findMany({ where: { paymentId: chargeback.paymentId } });
  let recovered = 0n;
  for (const transfer of after) {
    const before = snapshot.get(transfer.id);
    if (before?.onHold) recovered += transfer.reversedMinor - BigInt(before.reversedMinor);
  }
  const payment = await ctx.db.payment.findUniqueOrThrow({ where: { id: chargeback.paymentId }, include: { preorder: true } });
  const preorder = payment.preorder;
  if (!preorder) return;
  await inTx(ctx.db, async (tx) => {
    await lockRow(tx, 'batches', preorder.batchId);
    await lockRow(tx, 'preorders', preorder.id);
    await lockRow(tx, 'payments', payment.id);
    if (recovered > 0n) {
      await postJournals(
        tx,
        chargebackRecoveryJournals({ chargebackId, recoveredMinor: recovered, batchId: preorder.batchId, organisationId: chargeback.organisationId, preorderId: preorder.id, occurredAt: ctx.now() }),
      );
    }
    const p = await tx.payment.findUniqueOrThrow({ where: { id: payment.id } });
    const po = await tx.preorder.findUniqueOrThrow({ where: { id: preorder.id } });
    const marker = await tx.auditLog.findFirst({ where: { resourceType: 'Chargeback', resourceId: chargebackId, action: 'chargeback.settled' } });
    if (marker) return;
    const refundedMinor = p.refundedMinor + chargeback.amountMinor > p.amountMinor ? p.amountMinor : p.refundedMinor + chargeback.amountMinor;
    if (p.status === 'DISPUTED') await transitionPayment(tx, p, refundedMinor >= p.amountMinor ? 'REFUNDED' : 'PARTIALLY_REFUNDED', { refundedMinor });
    const now = ctx.now();
    // Refunds not sent yet are moot: the buyer was repaid through the card network. A refund the
    // chargeback does not fully cover goes to Finance (manual queue) instead of the provider.
    let covered = chargeback.amountMinor;
    const unsent = await tx.refund.findMany({ where: { paymentId: payment.id, status: { in: ['PENDING', 'FAILED'] } }, orderBy: { createdAt: 'asc' } });
    for (const r of unsent) {
      await transitionRefund(tx, r, 'PROCESSING');
      if (r.amountMinor <= covered) {
        covered -= r.amountMinor;
        await transitionRefund(tx, { id: r.id, status: 'PROCESSING' }, 'PROCESSED', { processedAt: now, lastError: `SETTLED_BY_CHARGEBACK:${chargebackId}` });
        await audit(tx, systemActor(requestId), {
          organisationId: chargeback.organisationId,
          action: 'refund.settled_by_chargeback',
          resourceType: 'Refund',
          resourceId: r.id,
          metadata: { chargebackId, amountMinor: Number(r.amountMinor) },
        });
      } else {
        await transitionRefund(tx, { id: r.id, status: 'PROCESSING' }, 'FAILED', { lastError: `CHARGEBACK_PARTIAL:${chargebackId}` });
        await transitionRefund(tx, { id: r.id, status: 'FAILED' }, 'MANUAL_REQUIRED', { lastError: `CHARGEBACK_PARTIAL:${chargebackId}: review the refund amount` });
      }
    }
    const preorderRefunded = po.refundedMinor + chargeback.amountMinor > po.paidMinor ? po.paidMinor : po.refundedMinor + chargeback.amountMinor;
    if (['CONFIRMED', 'LOCKED'].includes(po.status)) {
      if (isCounted(po)) await uncommitPreorderFromBatch(tx, po.batchId, po);
      await transitionPreorder(tx, po, 'REFUNDING', { cancelledAt: now, cancelReason: 'Chargeback lost' });
      await transitionPreorder(tx, { ...po, status: 'REFUNDING' }, preorderRefunded >= po.paidMinor ? 'REFUNDED' : 'PARTIALLY_REFUNDED', { refundedMinor: preorderRefunded });
    } else if (po.status === 'REFUNDING') {
      const open = await tx.refund.count({ where: { preorderId: po.id, status: { notIn: ['PROCESSED', 'PROCESSED_MANUALLY'] } } });
      if (open === 0) await transitionPreorder(tx, po, preorderRefunded >= po.paidMinor ? 'REFUNDED' : 'PARTIALLY_REFUNDED', { refundedMinor: preorderRefunded });
    }
    const batch = await tx.batch.findUniqueOrThrow({ where: { id: preorder.batchId }, select: { id: true, status: true } });
    await settleRefundingBatchIfDone(tx, batch, now);
    await audit(tx, systemActor(requestId), {
      organisationId: chargeback.organisationId,
      action: 'chargeback.settled',
      resourceType: 'Chargeback',
      resourceId: chargebackId,
      metadata: { recoveredMinor: Number(recovered), lossMinor: Number(chargeback.amountMinor - recovered) },
    });
  });
}

/** Finance attaches evidence (asset ids) and marks it submitted to the PA. */
export async function submitChargebackEvidence(ctx: MoneyContext, actor: MoneyActor, chargebackId: string, evidenceAssetIds: string[]): Promise<void> {
  await inTx(ctx.db, async (tx) => {
    if (!(await lockRow(tx, 'chargebacks', chargebackId))) throw notFound('Chargeback');
    const chargeback = await tx.chargeback.findUniqueOrThrow({ where: { id: chargebackId } });
    if (chargeback.status !== 'OPEN' && chargeback.status !== 'EVIDENCE_SUBMITTED') throw conflict('The chargeback is already resolved.');
    await tx.chargeback.update({ where: { id: chargebackId }, data: { status: 'EVIDENCE_SUBMITTED', evidenceAssetIds: [...new Set([...chargeback.evidenceAssetIds, ...evidenceAssetIds])] } });
    await audit(tx, actor, { organisationId: chargeback.organisationId, action: 'chargeback.evidence_submitted', resourceType: 'Chargeback', resourceId: chargebackId, metadata: { evidenceAssetIds } });
  });
}

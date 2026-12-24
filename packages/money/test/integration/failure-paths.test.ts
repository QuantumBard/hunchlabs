import { randomUUID } from 'node:crypto';

import { afterAll, describe, expect, it } from 'vitest';

import {
  acceptChargeback,
  approveManualRefund,
  cancelPreorderByBuyer,
  createCheckout,
  evaluateBatchClose,
  executeRefund,
  flagMissedDispatchDeadlines,
  handleMoneyOutboxEvent,
  istDateOf,
  listRiskSignals,
  recordManualRefund,
  resolveDiscrepancy,
  resolveRiskSignal,
  retryRefund,
  startProduction,
  reverseHeldTransfers,
  runDailyReconciliation,
  submitChargebackEvidence,
  sweepCancelledBatches,
  sweepRefunds,
} from '../../src/index.js';
import { actorOf, closeBatchAt, createBuyer, createUser, db, deliver, expectIdentity, type SeededBatch, seedBatch, type TestWorld, world } from './seed.js';

afterAll(async () => {
  await db().$disconnect();
});

const MINUTE = 60_000;
const staff = async (name: string) => actorOf((await createUser(name)).id, 'STAFF');

/** Reserve → pay → webhooks processed: a CONFIRMED pre-order of one 49,000 tier. */
async function paidPreorder(w: TestWorld, seeded: SeededBatch, name: string): Promise<{ preorderId: string; providerPaymentId: string; buyerId: string }> {
  const buyer = await createBuyer(name);
  const checkout = await createCheckout(
    w.ctx,
    actorOf(buyer.id),
    { batchId: seeded.batchId, termsVersionId: seeded.termsVersionId, items: [{ tierId: seeded.tierId, quantity: 1 }], addressId: buyer.addressId, confirmTotalMinor: 49_000n },
    `checkout-${randomUUID()}`,
  );
  const paid = w.mock.simulatePayment(checkout.payment!.providerOrderId, { outcome: 'success' });
  await deliver(w, w.mock.takeWebhooks());
  const preorder = await db().preorder.findUniqueOrThrow({ where: { id: checkout.preorder.id } });
  expect(preorder.status).toBe('CONFIRMED');
  return { preorderId: preorder.id, providerPaymentId: paid.payment.providerPaymentId, buyerId: buyer.id };
}

const refundsOf = (preorderId: string) => db().refund.findMany({ where: { preorderId }, orderBy: { createdAt: 'asc' } });

describe('FAILED batch → refunds with a provider failure → retries → manual queue (maker-checker)', () => {
  it('refunds every buyer exactly once, books the manual refund only after a second staff approval', async () => {
    const w = world();
    const seeded = await seedBatch();
    const ok = await paidPreorder(w, seeded, 'Asha Kulkarni');
    const failing = await paidPreorder(w, seeded, 'Ravi Menon');

    // The goal (98,000) needs both buyers: one cancels before the close (free, full refund).
    await cancelPreorderByBuyer(w.ctx, actorOf(ok.buyerId), ok.preorderId, { reason: 'CHANGED_MIND' });
    const [okRefund] = await refundsOf(ok.preorderId);
    expect(okRefund).toMatchObject({ status: 'PENDING', reason: 'BUYER_CANCELLED', amountMinor: 49_000n });
    // A second cancel is refused (already refunding), and creates nothing.
    await expect(cancelPreorderByBuyer(w.ctx, actorOf(ok.buyerId), ok.preorderId, { reason: 'CHANGED_MIND' })).rejects.toMatchObject({ status: 409 });
    expect(await refundsOf(ok.preorderId)).toHaveLength(1);
    expect(await executeRefund(w.ctx, okRefund!.id)).toBe('PROCESSED');
    expect(await executeRefund(w.ctx, okRefund!.id)).toBe('SKIPPED');
    expect((await db().preorder.findUniqueOrThrow({ where: { id: ok.preorderId } })).status).toBe('REFUNDED');
    await expectIdentity(seeded.batchId);

    // Close: 49,000 of 98,000 → FAILED, refund fan-out in the same transaction.
    await closeBatchAt(seeded.batchId, 60);
    expect(await evaluateBatchClose(w.ctx, seeded.batchId)).toBe('FAILED');
    expect(await evaluateBatchClose(w.ctx, seeded.batchId)).toBe('SKIPPED');
    expect((await db().batch.findUniqueOrThrow({ where: { id: seeded.batchId } })).status).toBe('REFUNDING');
    // The evaluator's own batch.failed event is a no-op for money (refunds already exist).
    expect(await handleMoneyOutboxEvent(w.ctx, { id: randomUUID(), eventType: 'batch.failed', payload: { batchId: seeded.batchId }, occurredAt: w.clock.now() })).toBe('REFUNDS:0');
    const [refund] = await refundsOf(failing.preorderId);
    expect(refund).toMatchObject({ status: 'PENDING', reason: 'BATCH_FAILED' });

    // Attempt 1 fails at the provider → FAILED with back-off (15 min). The mock's failure queue is
    // shared by every refund call, so each failure is queued right before the call that must fail.
    w.mock.failNextRefunds(1, 'throw');
    expect(await executeRefund(w.ctx, refund!.id)).toBe('FAILED');
    expect(await executeRefund(w.ctx, refund!.id)).toBe('SKIPPED'); // back-off not over
    // The shared test database may hold other runs' refunds, due once their back-off ends; the sweep
    // retries those too, so it runs with nothing queued. Assert on this refund only.
    await sweepRefunds(w.ctx);
    expect((await db().refund.findUniqueOrThrow({ where: { id: refund!.id } })).attempts).toBe(1);
    // Finance can force a retry inside the back-off (counts as an attempt).
    const financeA = await staff('Finance A');
    w.mock.failNextRefunds(1, 'throw');
    expect(await retryRefund(w.ctx, financeA, refund!.id, 'Bank was down')).toBe('FAILED');
    w.clock.advance(121 * MINUTE);
    // Attempt 3 exhausts REFUND_MAX_ATTEMPTS → manual queue + preorder.refund_failed.
    w.mock.failNextRefunds(1, 'throw');
    expect(await executeRefund(w.ctx, refund!.id)).toBe('MANUAL_REQUIRED');
    const manual = await db().refund.findUniqueOrThrow({ where: { id: refund!.id } });
    expect(manual).toMatchObject({ status: 'MANUAL_REQUIRED', attempts: 3 });
    expect(manual.lastError).toContain('Mock refund rejected');
    expect(await db().outboxEvent.count({ where: { aggregateId: failing.preorderId, eventType: 'preorder.refund_failed' } })).toBe(1);
    await expect(retryRefund(w.ctx, financeA, refund!.id)).rejects.toMatchObject({ status: 409 });
    expect(await executeRefund(w.ctx, refund!.id, { force: true })).toBe('SKIPPED');

    // Maker: Finance A records the UPI payment; checker must be someone else.
    await expect(approveManualRefund(w.ctx, financeA, refund!.id)).rejects.toMatchObject({ status: 409 });
    await expect(
      recordManualRefund(w.ctx, financeA, refund!.id, { destination: { method: 'UPI', vpa: 'ravi@okaxis' }, amountMinor: 48_999n, bankReference: 'UTR1', paidAt: w.clock.now() }),
    ).rejects.toMatchObject({ status: 422 });
    await recordManualRefund(w.ctx, financeA, refund!.id, {
      destination: { method: 'UPI', vpa: 'ravi@okaxis' },
      amountMinor: 49_000n,
      bankReference: 'UTR123456789',
      paidAt: w.clock.now(),
      reason: 'Provider refunds failing for this card issuer',
    });
    await expect(
      recordManualRefund(w.ctx, financeA, refund!.id, { destination: { method: 'UPI', vpa: 'ravi@okaxis' }, amountMinor: 49_000n, bankReference: 'UTR2', paidAt: w.clock.now() }),
    ).rejects.toMatchObject({ status: 409 });
    const recorded = await db().auditLog.findFirstOrThrow({ where: { resourceId: refund!.id, action: 'refund.manual_recorded' } });
    expect(recorded.metadata).toMatchObject({ reason: 'Provider refunds failing for this card issuer', destination: { method: 'UPI' } });
    expect(JSON.stringify(recorded.metadata)).not.toContain('ravi@okaxis');
    await expect(approveManualRefund(w.ctx, financeA, refund!.id)).rejects.toMatchObject({ code: 'MAKER_CHECKER_VIOLATION' });
    const financeB = await staff('Finance B');
    await approveManualRefund(w.ctx, financeB, refund!.id);
    await expect(approveManualRefund(w.ctx, financeB, refund!.id)).rejects.toMatchObject({ status: 409 });

    expect(await db().refund.findUniqueOrThrow({ where: { id: refund!.id } })).toMatchObject({ status: 'PROCESSED_MANUALLY', approvedById: financeB.userId, manualPayoutRef: 'UTR123456789' });
    expect((await db().preorder.findUniqueOrThrow({ where: { id: failing.preorderId } })).status).toBe('REFUNDED');
    expect((await db().batch.findUniqueOrThrow({ where: { id: seeded.batchId } })).status).toBe('REFUNDED');
    // The held money was pulled back from the seller's on-hold transfers (exactly once).
    const transfers = await db().providerTransfer.findMany({ where: { payment: { preorderId: failing.preorderId } } });
    expect(transfers.reduce((sum, t) => sum + t.reversedMinor, 0n)).toBe(49_000n);
    const ledger = await expectIdentity(seeded.batchId);
    expect(ledger.BUYER_LIABILITY ?? 0n).toBe(0n);
    expect(await db().ledgerJournal.count({ where: { idempotencyKey: `refund:${refund!.id}` } })).toBe(1);
    await sweepRefunds(w.ctx);
    expect(await db().ledgerJournal.count({ where: { idempotencyKey: `refund:${refund!.id}` } })).toBe(1);
  });
});

describe('cancellations decided outside the money engine', () => {
  it('seller/admin cancel (batch.cancelled) refunds once, however often the event is delivered', async () => {
    const w = world();
    const seeded = await seedBatch();
    const a = await paidPreorder(w, seeded, 'Meera Iyer');
    const b = await paidPreorder(w, seeded, 'Kabir Shah');
    // Catalog's cancel: the batch row moves to CANCELLED and batch.cancelled is emitted.
    await db().batch.update({ where: { id: seeded.batchId }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: 'Supplier fell through' } });
    const event = { id: randomUUID(), eventType: 'batch.cancelled', payload: { batchId: seeded.batchId }, occurredAt: w.clock.now() };
    expect(await handleMoneyOutboxEvent(w.ctx, event)).toBe('REFUNDS:2');
    expect(await handleMoneyOutboxEvent(w.ctx, event)).toBe('REFUNDS:0');
    await sweepCancelledBatches(w.ctx); // safety net: nothing left to fill in for this batch
    expect((await db().batch.findUniqueOrThrow({ where: { id: seeded.batchId } })).status).toBe('REFUNDING');
    for (const p of [a, b]) {
      const rows = await refundsOf(p.preorderId);
      expect(rows.map((r) => [r.reason, r.amountMinor])).toEqual([['BATCH_CANCELLED', 49_000n]]);
    }
    await sweepRefunds(w.ctx);
    for (const p of [a, b]) expect((await refundsOf(p.preorderId)).map((r) => r.status)).toEqual(['PROCESSED']);
    expect((await db().batch.findUniqueOrThrow({ where: { id: seeded.batchId } })).status).toBe('REFUNDED');
    const ledger = await expectIdentity(seeded.batchId);
    expect(ledger.BUYER_LIABILITY ?? 0n).toBe(0n);
    expect(ledger.PROVIDER_CLEARING ?? 0n).toBe(0n);
  });

  it('moderation force-fail (batch.failed) starts refunds; the sweep is a safety net for a lost event', async () => {
    const w = world();
    const seeded = await seedBatch();
    const a = await paidPreorder(w, seeded, 'Farah Khan');
    await db().batch.update({ where: { id: seeded.batchId }, data: { status: 'FAILED', failedAt: new Date() } });
    // The event never arrives: the sweep picks the FAILED batch with paid pre-orders up.
    expect(await sweepCancelledBatches(w.ctx)).toBeGreaterThanOrEqual(1);
    await sweepCancelledBatches(w.ctx);
    expect((await db().batch.findUniqueOrThrow({ where: { id: seeded.batchId } })).status).toBe('REFUNDING');
    expect(await handleMoneyOutboxEvent(w.ctx, { id: randomUUID(), eventType: 'batch.failed', payload: { batchId: seeded.batchId }, occurredAt: w.clock.now() })).toBe('REFUNDS:0');
    expect((await refundsOf(a.preorderId)).map((r) => r.reason)).toEqual(['BATCH_FAILED']);
    await sweepRefunds(w.ctx);
    expect((await refundsOf(a.preorderId)).map((r) => r.status)).toEqual(['PROCESSED']);
    expect((await db().batch.findUniqueOrThrow({ where: { id: seeded.batchId } })).status).toBe('REFUNDED');
    await expectIdentity(seeded.batchId);
  });

  it('a buyer cancels an unpaid reservation: units come back, no refund', async () => {
    const w = world();
    const seeded = await seedBatch();
    const buyer = await createBuyer('Ira Das');
    const checkout = await createCheckout(
      w.ctx,
      actorOf(buyer.id),
      { batchId: seeded.batchId, termsVersionId: seeded.termsVersionId, items: [{ tierId: seeded.tierId, quantity: 2 }], addressId: buyer.addressId, confirmTotalMinor: 98_000n },
      `checkout-${randomUUID()}`,
    );
    const reserved = await db().batch.findUniqueOrThrow({ where: { id: seeded.batchId }, select: { reservedUnits: true } });
    const units = (await db().preorder.findUniqueOrThrow({ where: { id: checkout.preorder.id } })).units;
    expect(units).toBeGreaterThan(0);
    expect(reserved.reservedUnits).toBe(units);
    const dto = await cancelPreorderByBuyer(w.ctx, actorOf(buyer.id), checkout.preorder.id, { reason: 'CHANGED_MIND' });
    expect(dto.status).toBe('EXPIRED');
    expect((await db().batch.findUniqueOrThrow({ where: { id: seeded.batchId }, select: { reservedUnits: true } })).reservedUnits).toBe(0);
    expect(await refundsOf(checkout.preorder.id)).toEqual([]);
  });
});

describe('chargebacks', () => {
  it('freezes refunds while open, keeps the evidence pack, and books an accepted loss exactly once', async () => {
    const w = world();
    const seeded = await seedBatch();
    const p = await paidPreorder(w, seeded, 'Dev Malhotra');
    const { disputeId, delivery } = w.mock.openDispute(p.providerPaymentId, { reasonCode: 'goods_not_received' });
    expect((await deliver(w, [delivery, delivery])).map((r) => r.status)).toEqual(['ACCEPTED', 'DUPLICATE']);
    const chargeback = await db().chargeback.findUniqueOrThrow({ where: { providerDisputeId: disputeId } });
    expect(chargeback).toMatchObject({ status: 'OPEN', amountMinor: 49_000n, preorderId: p.preorderId });
    expect((await db().payment.findFirstOrThrow({ where: { preorderId: p.preorderId } })).status).toBe('DISPUTED');
    const pack = await db().auditLog.findFirstOrThrow({ where: { resourceId: chargeback.id, action: 'chargeback.evidence_pack' } });
    expect(pack.metadata).toMatchObject({ evidence: { status: 'CONFIRMED', totalMinor: 49_000 } });

    // A refund requested meanwhile waits for the dispute (no double refund through two rails).
    await cancelPreorderByBuyer(w.ctx, actorOf(p.buyerId), p.preorderId, { reason: 'CHANGED_MIND' });
    const [refund] = await refundsOf(p.preorderId);
    expect(await executeRefund(w.ctx, refund!.id)).toBe('SKIPPED');

    const finance = await staff('Finance Disputes');
    await submitChargebackEvidence(w.ctx, finance, chargeback.id, [randomUUID()]);
    await acceptChargeback(w.ctx, finance, chargeback.id, 'Courier lost the parcel');
    await expect(acceptChargeback(w.ctx, finance, chargeback.id, 'again')).rejects.toMatchObject({ status: 409 });
    // The PA reports the loss: booked once, even when the webhook is delivered twice.
    const lost = w.mock.resolveDispute(disputeId, 'lost');
    w.mock.takeWebhooks();
    expect((await deliver(w, [lost, lost])).map((r) => r.status)).toEqual(['ACCEPTED', 'DUPLICATE']);
    const settled = await db().chargeback.findUniqueOrThrow({ where: { id: chargeback.id } });
    expect(settled.status).toBe('ACCEPTED');
    expect(settled.resolvedAt).not.toBeNull();
    expect(await db().ledgerJournal.count({ where: { batchId: seeded.batchId, type: 'CHARGEBACK' } })).toBe(1);
    expect(await db().auditLog.count({ where: { resourceId: chargeback.id, action: 'chargeback.settled' } })).toBe(1);
    // The buyer was repaid through the card network: the pending refund is settled, never sent.
    const moot = await db().refund.findUniqueOrThrow({ where: { id: refund!.id } });
    expect(moot).toMatchObject({ status: 'PROCESSED', providerRefundId: null, lastError: `SETTLED_BY_CHARGEBACK:${chargeback.id}` });
    expect(await w.ctx.provider.listRefunds(p.providerPaymentId)).toEqual([]);
    expect(await db().preorder.findUniqueOrThrow({ where: { id: p.preorderId } })).toMatchObject({ status: 'REFUNDED', refundedMinor: 49_000n });
    // Held money was pulled back from the seller and offsets the loss.
    const transfers = await db().providerTransfer.findMany({ where: { payment: { preorderId: p.preorderId } } });
    expect(transfers.reduce((sum, t) => sum + t.reversedMinor, 0n)).toBe(49_000n);
    const ledger = await expectIdentity(seeded.batchId);
    expect(ledger.BUYER_LIABILITY ?? 0n).toBe(0n);
    expect(ledger.PROVIDER_CLEARING ?? 0n).toBe(0n);
    expect(ledger.CHARGEBACK_LOSS ?? 0n).toBe(0n);
  });
});

describe('crash-safe reversals', () => {
  it('a reversal the database never recorded counts towards the next attempt instead of being repeated', async () => {
    const w = world();
    const seeded = await seedBatch();
    const p = await paidPreorder(w, seeded, 'Neha Rao');
    const holdback = await db().providerTransfer.findFirstOrThrow({ where: { payment: { preorderId: p.preorderId }, kind: 'HOLDBACK' } });
    // Simulate a crash: the provider reversed 1,000 but our row still says 0.
    await w.ctx.provider.reverseTransfer({ providerTransferId: holdback.providerTransferId, amountMinor: 1_000n, idempotencyKey: 'crashed' });
    expect(await reverseHeldTransfers(w.ctx, holdback.paymentId, 1_500n, 'test-partial')).toBe(0n);
    const live = await w.ctx.provider.fetchTransfer(holdback.providerTransferId);
    expect(live.amountReversedMinor).toBe(1_500n);
    expect((await db().providerTransfer.findUniqueOrThrow({ where: { id: holdback.id } })).reversedMinor).toBe(1_500n);
  });
});

describe('daily reconciliation', () => {
  it('raises one discrepancy per provider/ledger divergence and lets Finance resolve it', async () => {
    const w = world();
    const seeded = await seedBatch();
    const p = await paidPreorder(w, seeded, 'Tara Bose');
    const main = await db().providerTransfer.findFirstOrThrow({ where: { payment: { preorderId: p.preorderId }, kind: 'MAIN' } });
    w.mock.tamperTransfer(main.providerTransferId, { amountReversedMinor: 5_000n });
    const date = istDateOf(w.clock.now());
    const report = await runDailyReconciliation(w.ctx, date);
    expect(report.balanced).toBe(false);
    expect(report.mismatches).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'TRANSFER_STATE', reference: main.providerTransferId })]));
    await runDailyReconciliation(w.ctx, date); // re-run: same rows, not duplicates
    const rows = await db().reconciliationDiscrepancy.findMany({ where: { batchId: seeded.batchId } });
    const transferRow = rows.find((r) => r.kind === 'TRANSFER_STATE');
    expect(rows.filter((r) => r.kind === 'TRANSFER_STATE')).toHaveLength(1);
    expect(transferRow).toMatchObject({ status: 'OPEN', providerMinor: 24_400n, ledgerMinor: 29_400n, diffMinor: -5_000n });
    const finance = await staff('Finance Recon');
    await resolveDiscrepancy(w.ctx, finance, transferRow!.id, { status: 'RESOLVED', note: 'Provider-side manual reversal, reverted with support' });
    expect((await db().reconciliationDiscrepancy.findUniqueOrThrow({ where: { id: transferRow!.id } })).status).toBe('RESOLVED');
  });
});

describe('missed dispatch deadline (non-delivery path, §7.4)', () => {
  it('freezes releases and flags the batch once per published terms version for staff review', async () => {
    const w = world();
    const seeded = await seedBatch();
    await paidPreorder(w, seeded, 'Om Prakash');
    await paidPreorder(w, seeded, 'Lata Pillai');
    await closeBatchAt(seeded.batchId, 60);
    expect(await evaluateBatchClose(w.ctx, seeded.batchId)).toBe('NEEDS_REVIEW');
    const reviewer = await staff('Risk Reviewer');
    for (const signal of (await listRiskSignals(w.ctx, { batchId: seeded.batchId, open: true, limit: 50 })).items) {
      await resolveRiskSignal(w.ctx, reviewer, signal.id, { resolution: 'DISMISSED' });
    }
    expect(await evaluateBatchClose(w.ctx, seeded.batchId)).toBe('FUNDED');
    // Another seller cannot start this batch's production.
    const stranger = await seedBatch();
    await expect(startProduction(w.ctx, actorOf(stranger.ownerId), seeded.batchId, { organisationId: stranger.organisationId })).rejects.toMatchObject({ status: 404 });
    await startProduction(w.ctx, actorOf(seeded.ownerId), seeded.batchId, { organisationId: seeded.organisationId, note: 'Started' });

    await flagMissedDispatchDeadlines(w.ctx);
    expect(await db().auditLog.count({ where: { resourceId: seeded.batchId, action: 'batch.dispatch_deadline_missed' } })).toBe(0);
    // dispatchDeadlineAt of the published terms is 52 days out in the seed.
    w.clock.advance(60 * 86_400_000);
    await flagMissedDispatchDeadlines(w.ctx);
    await flagMissedDispatchDeadlines(w.ctx);
    const markers = await db().auditLog.findMany({ where: { resourceId: seeded.batchId, action: 'batch.dispatch_deadline_missed' } });
    expect(markers).toHaveLength(1);
    expect(markers[0]!.metadata).toMatchObject({ termsVersionId: seeded.termsVersionId, unshipped: 2, status: 'IN_PRODUCTION' });
    expect((await db().batch.findUniqueOrThrow({ where: { id: seeded.batchId } })).riskHold).toBe(true);
  });
});

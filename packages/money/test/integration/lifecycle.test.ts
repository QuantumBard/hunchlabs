import { randomUUID } from 'node:crypto';

import { afterAll, describe, expect, it } from 'vitest';

import {
  advanceAvailability,
  approvePayout,
  bulkUpdateShipments,
  buildManifest,
  createCheckout,
  evaluateBatchClose,
  listAdvanceRequests,
  listRiskSignals,
  lockManifest,
  MoneyError,
  rejectPayout,
  releasePayout,
  requestAdvance,
  resolveRiskSignal,
  startProduction,
  sweepDeliveryCompletion,
  updateShipment,
  verifyAdvancePo,
} from '../../src/index.js';
import { actorOf, closeBatchAt, createBuyer, createUser, db, DAY_MS, deliver, expectIdentity, ledgerOf, seedBatch, world } from './seed.js';

afterAll(async () => {
  await db().$disconnect();
});

const staff = async (name: string) => ({ ...actorOf((await createUser(name)).id, 'STAFF') });

describe('full lifecycle with the mock provider (Plan 02 §13 M4–M5)', () => {
  it('reserve → pay (duplicate + out-of-order webhooks) → FUNDED → PO-gated A → dispatch → B → holdback C → SETTLED', async () => {
    const w = world();
    const seeded = await seedBatch();
    const { batchId, organisationId, ownerId, termsVersionId, tierId } = seeded;
    const owner = actorOf(ownerId);
    const buyers = [await createBuyer('Asha Kulkarni'), await createBuyer('Ravi Menon')];

    // --- Reserve + pay -------------------------------------------------------------------
    const preorderIds: string[] = [];
    for (const [index, buyer] of buyers.entries()) {
      const input = { batchId, termsVersionId, items: [{ tierId, quantity: 1 }], addressId: buyer.addressId, confirmTotalMinor: 49_000n };
      const checkout = await createCheckout(w.ctx, actorOf(buyer.id), input, `checkout-${buyer.id}`);
      expect(checkout.preorder.status).toBe('PENDING_PAYMENT');
      // Same key → same pre-order and provider order (client retry).
      const replay = await createCheckout(w.ctx, actorOf(buyer.id), input, `checkout-${buyer.id}`);
      expect(replay.preorder.id).toBe(checkout.preorder.id);
      expect(checkout.payment).not.toBeNull();
      expect(replay.payment?.providerOrderId).toBe(checkout.payment?.providerOrderId);
      preorderIds.push(checkout.preorder.id);

      w.mock.simulatePayment(checkout.payment!.providerOrderId, { outcome: 'success' });
      const [authorized, captured] = w.mock.takeWebhooks();
      // Out of order for the second buyer; duplicate delivery for both.
      const order = index === 0 ? [authorized!, captured!, captured!] : [captured!, authorized!, captured!];
      const results = await deliver(w, order);
      expect(results.map((r) => r.status)).toEqual(['ACCEPTED', 'ACCEPTED', 'DUPLICATE']);
      const preorder = await db().preorder.findUniqueOrThrow({ where: { id: checkout.preorder.id } });
      expect(preorder.status).toBe('CONFIRMED');
      expect(preorder.paidMinor).toBe(49_000n);
      await expectIdentity(batchId);
    }
    let ledger = await ledgerOf(batchId);
    expect(ledger.PROVIDER_CLEARING).toBe(98_000n);
    const holds = await db().providerTransfer.findMany({ where: { batchId }, orderBy: [{ kind: 'asc' }] });
    expect(holds.map((t) => [t.kind, t.amountMinor, t.onHold])).toEqual([
      ['ADVANCE', 14_700n, true],
      ['ADVANCE', 14_700n, true],
      ['MAIN', 29_400n, true],
      ['MAIN', 29_400n, true],
      ['HOLDBACK', 4_900n, true],
      ['HOLDBACK', 4_900n, true],
    ]);

    // --- Close: two buyers are a concentration signal → review → FUNDED ---------------------
    await closeBatchAt(batchId, 60);
    expect(await evaluateBatchClose(w.ctx, batchId)).toBe('NEEDS_REVIEW');
    expect(await evaluateBatchClose(w.ctx, batchId)).toBe('NEEDS_REVIEW');
    expect(await db().auditLog.count({ where: { resourceId: batchId, action: 'batch.funding_review_required' } })).toBe(1);
    const reviewer = await staff('Risk Reviewer');
    const signals = await listRiskSignals(w.ctx, { batchId, open: true, limit: 50 });
    expect(signals.items.map((s) => s.code)).toContain('CONCENTRATION');
    for (const signal of signals.items) await resolveRiskSignal(w.ctx, reviewer, signal.id, { resolution: 'DISMISSED', note: 'Two known buyers' });
    expect(await evaluateBatchClose(w.ctx, batchId)).toBe('FUNDED');
    expect(await evaluateBatchClose(w.ctx, batchId)).toBe('SKIPPED');
    expect((await db().batch.findUniqueOrThrow({ where: { id: batchId } })).status).toBe('FUNDED');
    expect(await db().preorder.count({ where: { id: { in: preorderIds }, status: 'LOCKED' } })).toBe(2);
    expect(await db().outboxEvent.count({ where: { aggregateId: batchId, eventType: 'batch.funded' } })).toBe(1);

    // --- Tranche A: PO-gated advance with maker-checker -------------------------------------
    const advanceId = await requestAdvance(w.ctx, owner, organisationId, batchId, {
      supplierName: 'Millet Mills',
      supplierGstin: '29ABCDE1234F1Z5',
      poAmountMinor: 100_000n,
      requestedAmountMinor: 29_400n,
      poAssetIds: [randomUUID()],
      expectedSupplyDate: new Date(Date.now() + 5 * DAY_MS),
    });
    const verifier = await staff('Finance Verifier');
    const approver = await staff('Finance Approver');
    await expect(verifyAdvancePo(w.ctx, owner, advanceId)).rejects.toMatchObject({ code: 'MAKER_CHECKER_VIOLATION' });
    await expect(approvePayout(w.ctx, approver, advanceId, { confirmNetMinor: 29_400n })).rejects.toBeInstanceOf(MoneyError);
    await verifyAdvancePo(w.ctx, verifier, advanceId);
    await expect(approvePayout(w.ctx, verifier, advanceId, { confirmNetMinor: 29_400n })).rejects.toMatchObject({ code: 'MAKER_CHECKER_VIOLATION' });
    await expect(approvePayout(w.ctx, approver, advanceId, { confirmNetMinor: 29_399n })).rejects.toBeInstanceOf(MoneyError);
    await approvePayout(w.ctx, approver, advanceId, { confirmNetMinor: 29_400n });
    expect(await releasePayout(w.ctx, advanceId)).toBe('RELEASED');
    expect(await releasePayout(w.ctx, advanceId)).toBe('SKIPPED');
    const advance = await db().payout.findUniqueOrThrow({ where: { id: advanceId } });
    expect(advance).toMatchObject({ status: 'RELEASED', netMinor: 29_400n, approvedById: approver.userId, poVerifiedById: verifier.userId });
    expect(advance.spendProofDueAt).not.toBeNull();
    ledger = await expectIdentity(batchId);
    // Buyer money stays a liability until supply; the hold lives at the provider (on-hold transfers).
    expect(ledger.BUYER_LIABILITY).toBe(-(98_000n - 29_400n));
    expect(ledger.PROVIDER_CLEARING).toBe(98_000n - 29_400n);
    // Buyer Protection reserve: 0.5 % of filled GMV on a Tranche-A batch.
    expect(await db().ledgerJournal.count({ where: { batchId, type: 'RESERVE_FUNDED' } })).toBe(1);

    // --- Production + dispatch ----------------------------------------------------------------
    await startProduction(w.ctx, owner, batchId);
    const draft = await buildManifest(w.ctx, owner, organisationId, batchId);
    const locked = await lockManifest(w.ctx, owner, organisationId, draft.id);
    expect(locked.status).toBe('LOCKED');
    const preorders = await db().preorder.findMany({ where: { id: { in: preorderIds } }, orderBy: { number: 'asc' } });
    const handedOverAt = w.clock.now();
    const upload = await bulkUpdateShipments(
      w.ctx,
      owner,
      organisationId,
      draft.id,
      preorders.map((p, i) => ({ preorderNumber: p.number, carrier: 'Delhivery', awb: `AWB${i}${p.number.slice(-6)}`, handedOverAt })),
    );
    expect(upload).toEqual({ accepted: 2, rejected: [] });
    // Re-uploading the same sheet is harmless.
    expect(await bulkUpdateShipments(w.ctx, owner, organisationId, draft.id, preorders.map((p, i) => ({ preorderNumber: p.number, carrier: 'Delhivery', awb: `AWB${i}${p.number.slice(-6)}`, handedOverAt })))).toMatchObject({ rejected: [] });
    const batchAfterDispatch = await db().batch.findUniqueOrThrow({ where: { id: batchId } });
    expect(batchAfterDispatch.status).toBe('DISPATCHED');
    expect(await db().preorder.count({ where: { id: { in: preorderIds }, status: 'SHIPPED' } })).toBe(2);
    expect(await db().outboxEvent.count({ where: { aggregateId: batchId, eventType: 'batch.dispatched' } })).toBe(1);

    // --- Tranche B: fees, GST on fee, TCS/TDS withheld at release (§6.6) -------------------
    const dispatchPayout = await db().payout.findFirstOrThrow({ where: { batchId, type: 'DISPATCH_RELEASE' } });
    expect(dispatchPayout.status).toBe('AWAITING_APPROVAL');
    expect(dispatchPayout.grossMinor).toBe(58_800n);
    // fee 6 % of 98,000 = 5,880; GST 18 % = 1,058; TCS 0.5 % of taxable 93,333 = 467; TDS 0.1 % = 93.
    expect(dispatchPayout).toMatchObject({ commissionMinor: 5_880n, gstOnCommissionMinor: 1_058n, tcsMinor: 467n, tdsMinor: 93n });
    expect(dispatchPayout.netMinor).toBe(58_800n - 5_880n - 1_058n - 467n - 93n);
    await approvePayout(w.ctx, approver, dispatchPayout.id, { confirmNetMinor: dispatchPayout.netMinor });
    expect(await releasePayout(w.ctx, dispatchPayout.id)).toBe('RELEASED');
    await expectIdentity(batchId);
    const invoice = await db().platformInvoice.findFirstOrThrow({ where: { batchId } });
    expect(invoice).toMatchObject({ taxableMinor: 5_880n, gstMinor: 1_058n, totalMinor: 6_938n });
    expect(invoice.number).toMatch(/^HL\/PI\/\d{2}-\d{2}\/\d{6}$/);
    const withholdings = await db().taxWithholding.findMany({ where: { organisationId }, orderBy: { kind: 'asc' } });
    expect(withholdings.map((t) => [t.kind, t.amountMinor])).toEqual([
      ['TCS', 467n],
      ['TDS', 93n],
    ]);

    // --- Delivery → return window → holdback C → SETTLED ---------------------------------------
    const shipments = await db().shipment.findMany({ where: { manifestId: draft.id } });
    for (const shipment of shipments) {
      await updateShipment(w.ctx, owner, organisationId, shipment.id, { status: 'DELIVERED', deliveredAt: w.clock.now() });
    }
    expect(await db().preorder.count({ where: { id: { in: preorderIds }, status: 'DELIVERED' } })).toBe(2);
    // Sweeps see the whole (shared) test database: assert on this batch's rows.
    await sweepDeliveryCompletion(w.ctx);
    expect(await db().preorder.count({ where: { id: { in: preorderIds }, status: 'DELIVERED' } })).toBe(2); // return window still open
    w.clock.advance(8 * DAY_MS);
    expect((await sweepDeliveryCompletion(w.ctx)).completed).toBeGreaterThanOrEqual(2);
    expect(await db().preorder.count({ where: { id: { in: preorderIds }, status: 'COMPLETED' } })).toBe(2);
    const holdback = await db().payout.findFirstOrThrow({ where: { batchId, type: 'HOLDBACK_RELEASE' } });
    expect(holdback.netMinor).toBe(9_800n);
    await approvePayout(w.ctx, approver, holdback.id, { confirmNetMinor: 9_800n });
    expect(await releasePayout(w.ctx, holdback.id)).toBe('RELEASED');

    const settled = await db().batch.findUniqueOrThrow({ where: { id: batchId } });
    expect(settled.status).toBe('SETTLED');
    ledger = await expectIdentity(batchId);
    expect(ledger.SELLER_PAYABLE ?? 0n).toBe(0n);
    expect(ledger.BUYER_LIABILITY ?? 0n).toBe(0n);
    expect(ledger.PROVIDER_CLEARING ?? 0n).toBe(0n);
    const released = await db().payout.aggregate({ where: { batchId, status: 'RELEASED' }, _sum: { netMinor: true } });
    expect(released._sum.netMinor).toBe(98_000n - 5_880n - 1_058n - 467n - 93n);
    // Every money movement is a balanced journal (HL002 enforces it; double-check here).
    const journals = await db().ledgerJournal.findMany({ where: { batchId }, include: { entries: true } });
    for (const journal of journals) expect(journal.entries.reduce((sum, e) => sum + e.amountMinor, 0n)).toBe(0n);
    expect(w.errors.filter((e) => !e.includes('deferred'))).toEqual([]);
  });
});

describe('production advance with delivery fees (§6.4 rule 1, whole shares)', () => {
  it('a full request releases every share; a smaller one takes the largest shares that fit', async () => {
    const w = world();
    const { batchId, organisationId, ownerId, termsVersionId, tierId } = await seedBatch({ deliveryFeeMinor: 4_000n });
    const owner = actorOf(ownerId);
    // ₹490 + ₹40 delivery, then 2 × ₹490 + ₹40: shares are 30 % of each payment, delivery included.
    for (const [buyer, quantity, total] of [
      [await createBuyer('Asha Kulkarni'), 1, 53_000n],
      [await createBuyer('Ravi Menon'), 2, 102_000n],
    ] as const) {
      const checkout = await createCheckout(w.ctx, actorOf(buyer.id), { batchId, termsVersionId, items: [{ tierId, quantity }], addressId: buyer.addressId, confirmTotalMinor: total }, `checkout-${buyer.id}`);
      w.mock.simulatePayment(checkout.payment!.providerOrderId, { outcome: 'success' });
      await deliver(w, w.mock.takeWebhooks());
      w.clock.advance(60_000);
    }
    await closeBatchAt(batchId, 60);
    expect(await evaluateBatchClose(w.ctx, batchId)).toBe('NEEDS_REVIEW');
    const reviewer = await staff('Risk Reviewer');
    for (const signal of (await listRiskSignals(w.ctx, { batchId, open: true, limit: 50 })).items) {
      await resolveRiskSignal(w.ctx, reviewer, signal.id, { resolution: 'DISMISSED', note: 'Two known buyers' });
    }
    expect(await evaluateBatchClose(w.ctx, batchId)).toBe('FUNDED');
    // 30 % of committed goods (₹1,470) would be ₹441, below the ₹465 of shares: no full request could ever fit it.
    expect(await advanceAvailability(w.ctx, organisationId, batchId)).toEqual({ advanceBps: 3000, shareAmountsMinor: [15_900, 30_600], availableMinor: 46_500 });
    await expect(advanceAvailability(w.ctx, randomUUID(), batchId)).rejects.toMatchObject({ code: 'NOT_FOUND' });

    const po = { supplierName: 'Millet Mills', supplierGstin: '29ABCDE1234F1Z5', poAmountMinor: 100_000n, poAssetIds: [randomUUID()], expectedSupplyDate: new Date(Date.now() + 5 * DAY_MS) };
    await expect(requestAdvance(w.ctx, owner, organisationId, batchId, { ...po, requestedAmountMinor: 15_000n })).rejects.toMatchObject({
      details: { field: 'requestedAmountMinor', smallestShareMinor: 15_900 },
    });
    // ₹400 asked: the ₹306 share fits; adding the ₹159 one would overshoot. The oldest share alone would be ₹159.
    const partial = await requestAdvance(w.ctx, owner, organisationId, batchId, { ...po, requestedAmountMinor: 40_000n });
    expect((await db().payout.findUniqueOrThrow({ where: { id: partial } })).grossMinor).toBe(30_600n);
    expect((await listAdvanceRequests(w.ctx, organisationId, batchId))[0]).toMatchObject({ requestedAmountMinor: 40_000, releaseAmountMinor: 30_600, approvedAmountMinor: null });
    await rejectPayout(w.ctx, await staff('Finance Verifier'), partial, 'Seller asked for the full advance instead');

    const full = await requestAdvance(w.ctx, owner, organisationId, batchId, { ...po, requestedAmountMinor: 46_500n });
    await verifyAdvancePo(w.ctx, await staff('Finance Verifier'), full);
    await approvePayout(w.ctx, await staff('Finance Approver'), full, { confirmNetMinor: 46_500n });
    expect(await releasePayout(w.ctx, full)).toBe('RELEASED');
    expect((await db().payout.findUniqueOrThrow({ where: { id: full } })).netMinor).toBe(46_500n);
    expect(await db().providerTransfer.count({ where: { batchId, kind: 'ADVANCE', onHold: true } })).toBe(0);
    expect(await advanceAvailability(w.ctx, organisationId, batchId)).toMatchObject({ shareAmountsMinor: [], availableMinor: 0 });
    await expectIdentity(batchId);
  });
});

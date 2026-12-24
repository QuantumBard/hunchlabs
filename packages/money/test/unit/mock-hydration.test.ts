import { describe, expect, it, vi } from 'vitest';

import { hydrateMockProvider, MockPaymentProvider, type MoneyContext, ProviderError } from '../../src/index.js';
import { MOCK_SECRETS, testConfig } from './helpers.js';

const now = new Date('2026-12-24T10:00:00Z');
const make = () => new MockPaymentProvider({ ...MOCK_SECRETS, now: () => now });
const refundInput = (key: string, amountMinor: bigint, reverseAll = false) => ({
  providerPaymentId: 'pay_mock_1',
  amountMinor,
  reverseAll,
  speed: 'normal' as const,
  refundRef: key,
  idempotencyKey: `refund:${key}`,
});

async function capturedPayment(mock: MockPaymentProvider) {
  const order = await mock.createOrder({
    amountMinor: 49_000n,
    currency: 'INR',
    receipt: 'HL-PO-26-123456789',
    idempotencyKey: 'checkout:abc',
    notes: { preorderId: 'p1' },
    transfers: [
      { tranche: 'A', amountMinor: 14_700n, linkedAccountRef: 'acc_1' },
      { tranche: 'B', amountMinor: 29_400n, linkedAccountRef: 'acc_1' },
      { tranche: 'C', amountMinor: 4_900n, linkedAccountRef: 'acc_1' },
    ],
  });
  return mock.simulatePayment(order.providerOrderId, { outcome: 'success' }).payment;
}

describe('MockPaymentProvider.adopt (restart recovery)', () => {
  it('lets a fresh process release, reverse and refund what another process created', async () => {
    const api = make();
    const payment = await capturedPayment(api);
    const [a, b] = api.transfersOf(payment.providerPaymentId);
    const restarted = make();
    await expect(restarted.releaseTransfer(a!.providerTransferId)).rejects.toMatchObject({ code: 'NOT_FOUND' });

    expect(restarted.adopt({ payments: [payment], transfers: api.transfersOf(payment.providerPaymentId) })).toEqual({ payments: 1, transfers: 3, refunds: 0 });
    expect((await restarted.releaseTransfer(a!.providerTransferId)).onHold).toBe(false);
    const swept = await restarted.reverseTransfer({ providerTransferId: b!.providerTransferId, amountMinor: 1_000n, idempotencyKey: 'fee-sweep:1' });
    expect(swept.status).toBe('partially_reversed');
    const refund = await restarted.createRefund({ ...refundInput('r1', 4_900n), providerPaymentId: payment.providerPaymentId });
    expect(refund.status).toBe('processed');
  });

  it('keeps what it already knows and answers a retried refund key with the adopted refund', async () => {
    const mock = make();
    const payment = await capturedPayment(mock);
    const [a] = mock.transfersOf(payment.providerPaymentId);
    await mock.releaseTransfer(a!.providerTransferId);
    expect(mock.adopt({ payments: [{ ...payment, status: 'failed' }], transfers: [{ ...a!, onHold: true }] })).toEqual({ payments: 0, transfers: 0, refunds: 0 });
    expect((await mock.fetchTransfer(a!.providerTransferId)).onHold).toBe(false);
    expect((await mock.fetchPayment(payment.providerPaymentId)).status).toBe('captured');

    const known = { providerRefundId: 'rfnd_mock_known', providerPaymentId: payment.providerPaymentId, amountMinor: 4_900n, status: 'pending' as const, arn: null, refundRef: 'r1', failureReason: null };
    expect(mock.adopt({ refunds: [{ ...known, idempotencyKey: 'refund:r1' }] }).refunds).toBe(1);
    const retried = await mock.createRefund({ ...refundInput('r1', 4_900n, true), providerPaymentId: payment.providerPaymentId });
    expect(retried.providerRefundId).toBe('rfnd_mock_known');
  });
});

describe('hydrateMockProvider', () => {
  const linked = { providerAccountId: 'acc_1' };
  const paid = { providerPaymentId: 'pay_mock_1' };
  const rows = {
    payments: [
      {
        providerPaymentId: 'pay_mock_1',
        providerOrderId: 'order_mock_1',
        amountMinor: 49_000n,
        refundedMinor: 0n,
        currency: 'INR',
        status: 'CAPTURED',
        method: 'upi',
        capturedAt: now,
        failureCode: null,
        providerFeeMinor: 980n,
        providerTaxMinor: 176n,
      },
    ],
    transfers: [
      { providerTransferId: 'trf_A', kind: 'ADVANCE', amountMinor: 14_700n, reversedMinor: 0n, onHold: false, status: 'RELEASED', settlementId: null, payment: paid, linkedAccount: linked },
      { providerTransferId: 'trf_B', kind: 'MAIN', amountMinor: 29_400n, reversedMinor: 1_000n, onHold: false, status: 'RELEASED', settlementId: null, payment: paid, linkedAccount: linked },
      { providerTransferId: 'trf_C', kind: 'HOLDBACK', amountMinor: 4_900n, reversedMinor: 0n, onHold: true, status: 'ON_HOLD', settlementId: null, payment: paid, linkedAccount: linked },
    ],
    refunds: [{ id: 'refund-1', providerRefundId: 'rfnd_1', amountMinor: 4_900n, status: 'PROCESSING', arn: null, lastError: null, idempotencyKey: 'refund:refund-1', payment: paid }],
  };
  const fakeDb = () => ({
    payment: { findMany: vi.fn(async () => rows.payments) },
    providerTransfer: { findMany: vi.fn(async () => rows.transfers) },
    refund: { findMany: vi.fn(async () => rows.refunds) },
  });
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const ctxWith = (provider: unknown, db: unknown, hosted = false) => {
    const config = testConfig();
    return { provider, db, config: { ...config, provider: { ...config.provider, hosted } }, logger } as unknown as MoneyContext;
  };

  it('rebuilds a restarted mock from our payments, transfers and refunds', async () => {
    const mock = make();
    const db = fakeDb();
    expect(await hydrateMockProvider(ctxWith(mock, db))).toEqual({ payments: 1, transfers: 3, refunds: 1 });
    expect(db.payment.findMany.mock.calls[0]).toMatchObject([{ where: { provider: 'mock' } }]);
    expect(await mock.fetchTransfer('trf_A')).toMatchObject({ tranche: 'A', onHold: false, status: 'processed', linkedAccountRef: 'acc_1', providerPaymentId: 'pay_mock_1' });
    expect(await mock.fetchTransfer('trf_B')).toMatchObject({ tranche: 'B', status: 'partially_reversed', amountReversedMinor: 1_000n });
    expect(await mock.fetchTransfer('trf_C')).toMatchObject({ tranche: 'C', onHold: true, status: 'processed' });
    expect((await mock.fetchRefund('rfnd_1')).status).toBe('pending');
    // The accepted refund already counts against the payment, so a second full refund is refused.
    expect(await mock.fetchPayment('pay_mock_1')).toMatchObject({ status: 'captured', amountRefundedMinor: 4_900n });
    await expect(mock.createRefund(refundInput('r2', 49_000n))).rejects.toBeInstanceOf(ProviderError);
    expect((await mock.createRefund(refundInput('refund-1', 4_900n))).providerRefundId).toBe('rfnd_1');
    expect((await mock.releaseTransfer('trf_C')).onHold).toBe(false);
  });

  it('does nothing for a real provider or a hosted environment, and never throws', async () => {
    const db = fakeDb();
    expect(await hydrateMockProvider(ctxWith({ name: 'razorpay' }, db))).toBeNull();
    expect(await hydrateMockProvider(ctxWith(make(), db, true))).toBeNull();
    expect(db.payment.findMany).not.toHaveBeenCalled();
    const broken = {
      ...fakeDb(),
      refund: {
        findMany: vi.fn(async () => {
          throw new Error('relation "refunds" does not exist');
        }),
      },
    };
    expect(await hydrateMockProvider(ctxWith(make(), broken))).toBeNull();
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('hydration failed'), { error: 'relation "refunds" does not exist' });
  });
});

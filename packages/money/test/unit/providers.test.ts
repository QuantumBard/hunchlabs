import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { createPaymentProvider, hmacSha256Hex, MockPaymentProvider, ProviderError, RazorpayRouteProvider } from '../../src/index.js';
import { MOCK_SECRETS } from './helpers.js';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'razorpay');
const fixture = (name: string) => readFileSync(join(FIXTURES, name));
const now = new Date('2026-12-24T10:00:00Z');

const orderInput = (key = 'checkout:abc') => ({
  amountMinor: 49_000n,
  currency: 'INR',
  receipt: 'HL-PO-26-123456789',
  idempotencyKey: key,
  notes: { preorderId: 'p1' },
  transfers: [
    { tranche: 'A' as const, amountMinor: 14_700n, linkedAccountRef: 'acc_1' },
    { tranche: 'B' as const, amountMinor: 29_400n, linkedAccountRef: 'acc_1' },
    { tranche: 'C' as const, amountMinor: 4_900n, linkedAccountRef: 'acc_1' },
  ],
});

describe('MockPaymentProvider (deterministic, scriptable)', () => {
  const make = () => new MockPaymentProvider({ ...MOCK_SECRETS, now: () => now });

  it('creates idempotent orders and on-hold transfers per tranche on success', async () => {
    const mock = make();
    const a = await mock.createOrder(orderInput());
    const b = await mock.createOrder(orderInput());
    expect(a.providerOrderId).toBe(b.providerOrderId);
    const { payment, signature } = mock.simulatePayment(a.providerOrderId, { outcome: 'success' });
    expect(payment.status).toBe('captured');
    expect(mock.verifyPaymentSignature({ providerOrderId: a.providerOrderId, providerPaymentId: payment.providerPaymentId, signature })).toBe(true);
    expect(mock.verifyPaymentSignature({ providerOrderId: a.providerOrderId, providerPaymentId: payment.providerPaymentId, signature: 'x'.repeat(64) })).toBe(false);
    const transfers = mock.transfersOf(payment.providerPaymentId);
    expect(transfers.map((t) => [t.tranche, t.amountMinor, t.onHold])).toEqual([
      ['A', 14_700n, true],
      ['B', 29_400n, true],
      ['C', 4_900n, true],
    ]);
    expect(mock.takeWebhooks().map((w) => w.eventType)).toEqual(['payment.authorized', 'payment.captured']);
  });

  it('declines without transfers and signs every webhook (replay window, tamper detection)', async () => {
    const mock = make();
    const order = await mock.createOrder(orderInput('k2'));
    mock.simulatePayment(order.providerOrderId, { outcome: 'declined' });
    const [delivery] = mock.takeWebhooks();
    expect(delivery?.eventType).toBe('payment.failed');
    const ok = mock.verifyWebhook({ rawBody: delivery!.rawBody, headers: delivery!.headers, now });
    expect(ok).toMatchObject({ valid: true, eventType: 'payment.failed' });
    const tampered = Buffer.from(delivery!.rawBody.toString('utf8').replace('payment.failed', 'payment.captured'));
    expect(mock.verifyWebhook({ rawBody: tampered, headers: delivery!.headers, now }).valid).toBe(false);
    const stale = mock.verifyWebhook({ rawBody: delivery!.rawBody, headers: delivery!.headers, now: new Date(now.getTime() + 301_000) });
    expect(stale.valid).toBe(false);
    expect(mock.parseWebhook(delivery!.rawBody).type).toBe('payment.failed');
  });

  it('scripted refund failures: thrown (retryable) and bank rejection via webhook leave the money untouched', async () => {
    const mock = make();
    const order = await mock.createOrder(orderInput('k3'));
    const { payment } = mock.simulatePayment(order.providerOrderId, { outcome: 'success' });
    mock.takeWebhooks();
    mock.failNextRefunds(1, 'throw');
    await expect(
      mock.createRefund({ providerPaymentId: payment.providerPaymentId, amountMinor: 49_000n, reverseAll: true, speed: 'normal', refundRef: 'r1', idempotencyKey: 'r1:1' }),
    ).rejects.toMatchObject({ retryable: true });
    mock.failNextRefunds(1, 'webhook');
    const pending = await mock.createRefund({ providerPaymentId: payment.providerPaymentId, amountMinor: 49_000n, reverseAll: true, speed: 'normal', refundRef: 'r1', idempotencyKey: 'r1:2' });
    expect(pending.status).toBe('pending');
    expect(mock.takeWebhooks().map((w) => w.eventType)).toEqual(['refund.failed']);
    expect(mock.transfersOf(payment.providerPaymentId).every((t) => t.amountReversedMinor === 0n)).toBe(true);
    const done = await mock.createRefund({ providerPaymentId: payment.providerPaymentId, amountMinor: 49_000n, reverseAll: true, speed: 'normal', refundRef: 'r1', idempotencyKey: 'r1:3' });
    expect(done.status).toBe('processed');
    // reverse_all pulled back every on-hold transfer.
    expect(mock.transfersOf(payment.providerPaymentId).every((t) => t.amountReversedMinor === t.amountMinor)).toBe(true);
    const again = await mock.createRefund({ providerPaymentId: payment.providerPaymentId, amountMinor: 49_000n, reverseAll: true, speed: 'normal', refundRef: 'r1', idempotencyKey: 'r1:3' });
    expect(again.providerRefundId).toBe(done.providerRefundId);
  });

  it('releases and partially reverses transfers', async () => {
    const mock = make();
    const order = await mock.createOrder(orderInput('k4'));
    const { payment } = mock.simulatePayment(order.providerOrderId, { outcome: 'success' });
    const [a, b] = mock.transfersOf(payment.providerPaymentId);
    const reversed = await mock.reverseTransfer({ providerTransferId: b!.providerTransferId, amountMinor: 1_000n, idempotencyKey: 'sweep:1' });
    expect(reversed.amountReversedMinor).toBe(1_000n);
    // Like Route, reversals are not idempotent at the provider: the engine reads the transfer
    // before every reversal (fetch-then-act) and only reverses the missing difference.
    const live = await mock.fetchTransfer(b!.providerTransferId);
    expect(live.amountReversedMinor).toBe(1_000n);
    const released = await mock.releaseTransfer(a!.providerTransferId);
    expect(released.onHold).toBe(false);
  });

  it('is refused in hosted environments by the factory', () => {
    expect(() => createPaymentProvider({ provider: 'mock', ...MOCK_SECRETS, hosted: true })).toThrow(/hosted/);
    expect(() => createPaymentProvider({ provider: 'payu', ...MOCK_SECRETS, hosted: false })).toThrow(/no adapter/);
    expect(createPaymentProvider({ provider: 'mock', ...MOCK_SECRETS, hosted: false }).name).toBe('mock');
  });
});

describe('RazorpayRouteProvider (recorded fixtures, no network)', () => {
  type Call = { method: string; url: string; body: unknown; auth: string | null };
  function fakeFetch(routes: Record<string, { status?: number; body: unknown }>) {
    const calls: Call[] = [];
    const impl = (async (url: string | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const path = String(url).replace('https://api.razorpay.com', '');
      calls.push({ method, url: path, body: init?.body ? JSON.parse(String(init.body)) : null, auth: (init?.headers as Record<string, string>)?.Authorization ?? null });
      const route = routes[`${method} ${path}`];
      if (!route) return new Response(JSON.stringify({ error: { code: 'BAD_REQUEST_ERROR', description: 'no route' } }), { status: 400 });
      return new Response(JSON.stringify(route.body), { status: route.status ?? 200 });
    }) as typeof fetch;
    return { calls, impl };
  }
  const secrets = { keyId: 'rzp_test_key', keySecret: 'rzp_test_secret', webhookSecret: 'whsec_test' };

  it('creates orders with order-level on-hold transfers per tranche', async () => {
    const { calls, impl } = fakeFetch({ 'POST /v1/orders': { body: JSON.parse(fixture('order.json').toString()) } });
    const rzp = new RazorpayRouteProvider({ ...secrets, fetch: impl });
    const order = await rzp.createOrder(orderInput());
    expect(order).toEqual({ providerOrderId: 'order_PzQw8b1sZr3Xyz', amountMinor: 49_000n, currency: 'INR', status: 'created' });
    const call = calls[0]!;
    expect(call.auth).toBe(`Basic ${Buffer.from('rzp_test_key:rzp_test_secret').toString('base64')}`);
    expect(call.body).toMatchObject({
      amount: 49000,
      currency: 'INR',
      transfers: [
        { account: 'acc_1', amount: 14700, on_hold: 1, notes: { hl_tranche: 'A' } },
        { account: 'acc_1', amount: 29400, on_hold: 1, notes: { hl_tranche: 'B' } },
        { account: 'acc_1', amount: 4900, on_hold: 1, notes: { hl_tranche: 'C' } },
      ],
    });
  });

  it('verifies webhooks with HMAC-SHA256 over the raw body and parses captured payments', () => {
    const rzp = new RazorpayRouteProvider(secrets);
    const raw = fixture('payment-captured.webhook.json');
    const headers = { 'x-razorpay-signature': hmacSha256Hex('whsec_test', raw), 'x-razorpay-event-id': 'evt_1' };
    expect(rzp.verifyWebhook({ rawBody: raw, headers, now })).toMatchObject({ valid: true, eventId: 'evt_1', eventType: 'payment.captured' });
    expect(rzp.verifyWebhook({ rawBody: Buffer.from(`${raw.toString()} `), headers, now }).valid).toBe(false);
    expect(rzp.verifyWebhook({ rawBody: raw, headers: { 'x-razorpay-signature': headers['x-razorpay-signature'] }, now }).reason).toBe('MISSING_EVENT_ID');
    const parsed = rzp.parseWebhook(raw);
    expect(parsed).toMatchObject({ type: 'payment.captured', providerPaymentId: 'pay_PzQx1AbCdEfGh', providerOrderId: 'order_PzQw8b1sZr3Xyz', amountMinor: 49_000n });
    expect(parsed.hint.payment).toMatchObject({ status: 'captured', feeMinor: 980n, taxMinor: 150n, instrumentRef: 'buyer@okaxis' });
  });

  it('parses refunds, disputes and account activation', () => {
    const rzp = new RazorpayRouteProvider(secrets);
    expect(rzp.parseWebhook(fixture('refund-processed.webhook.json'))).toMatchObject({
      type: 'refund.processed',
      providerRefundId: 'rfnd_PzR00000001',
      refundRef: '4b9f6c1e-0000-4000-8000-000000000009',
      arn: '74836378239112345678901',
      amountMinor: 49_000n,
    });
    const dispute = rzp.parseWebhook(fixture('dispute-created.webhook.json'));
    expect(dispute).toMatchObject({ type: 'dispute.created', providerDisputeId: 'disp_PzS0000001', disputeReasonCode: 'goods_not_received', amountMinor: 49_000n });
    expect(dispute.disputeRespondBy?.toISOString()).toBe('2026-01-01T10:00:00.000Z');
    expect(rzp.parseWebhook(fixture('account-activated.webhook.json'))).toMatchObject({ type: 'account.status_changed', providerAccountId: 'acc_SellerLinked01', accountStatus: 'ACTIVATED' });
  });

  it('maps transfers (tranche from notes) and the callback signature', async () => {
    const { impl } = fakeFetch({ 'GET /v1/payments/pay_PzQx1AbCdEfGh/transfers': { body: JSON.parse(fixture('transfers.json').toString()) } });
    const rzp = new RazorpayRouteProvider({ ...secrets, fetch: impl });
    const transfers = await rzp.listPaymentTransfers('pay_PzQx1AbCdEfGh');
    expect(transfers.map((t) => [t.tranche, t.amountMinor, t.onHold])).toEqual([
      ['A', 14_700n, true],
      ['B', 29_400n, true],
      ['C', 4_900n, true],
    ]);
    const signature = hmacSha256Hex('rzp_test_secret', 'order_PzQw8b1sZr3Xyz|pay_PzQx1AbCdEfGh');
    expect(rzp.verifyPaymentSignature({ providerOrderId: 'order_PzQw8b1sZr3Xyz', providerPaymentId: 'pay_PzQx1AbCdEfGh', signature })).toBe(true);
  });

  it('sends refunds with reverse_all and marks 5xx/429 as retryable', async () => {
    const { calls, impl } = fakeFetch({
      'POST /v1/payments/pay_1/refund': { body: { id: 'rfnd_1', payment_id: 'pay_1', amount: 49000, status: 'pending', notes: { hl_refund_id: 'r1' } } },
      'GET /v1/payments/pay_2': { status: 503, body: { error: { code: 'SERVER_ERROR', description: 'try later' } } },
      'GET /v1/payments/pay_3': { status: 400, body: { error: { code: 'BAD_REQUEST_ERROR', description: 'bad id' } } },
    });
    const rzp = new RazorpayRouteProvider({ ...secrets, fetch: impl });
    const refund = await rzp.createRefund({ providerPaymentId: 'pay_1', amountMinor: 49_000n, reverseAll: true, speed: 'normal', refundRef: 'r1', idempotencyKey: 'refund:r1:1' });
    expect(refund).toMatchObject({ providerRefundId: 'rfnd_1', status: 'pending', refundRef: 'r1' });
    expect(calls[0]?.body).toMatchObject({ amount: 49000, speed: 'normal', reverse_all: 1, notes: { hl_refund_id: 'r1' } });
    await expect(rzp.fetchPayment('pay_2')).rejects.toMatchObject({ retryable: true, httpStatus: 503 });
    await expect(rzp.fetchPayment('pay_3')).rejects.toBeInstanceOf(ProviderError);
    await expect(rzp.fetchPayment('pay_3')).rejects.toMatchObject({ retryable: false, code: 'BAD_REQUEST_ERROR' });
  });
});

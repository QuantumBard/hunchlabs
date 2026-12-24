import { hmacSha256Hex, safeEqual, sha256Hex } from '../crypto.js';
import {
  type CreateLinkedAccountInput,
  type CreateOrderInput,
  type CreateRefundInput,
  emptyParsedEvent,
  headerValue,
  type ParsedEventType,
  type ParsedPaymentEvent,
  type PaymentProviderPort,
  ProviderError,
  type ProviderLinkedAccountResult,
  type ProviderLinkedAccountStatus,
  type ProviderOrder,
  type ProviderPayment,
  type ProviderRefund,
  type ProviderTransfer,
  type Tranche,
  type TransferPlanLine,
  type WebhookVerification,
} from './port.js';

/**
 * Deterministic in-memory payment aggregator with Razorpay Route semantics (order-level on-hold
 * transfers, `reverse_all` refunds, partial reversals, hold release, disputes, linked accounts).
 * Used by every test and by local dev. Scriptable failures: declined payments, refund failures
 * (thrown or via `refund.failed` webhook), pending refunds, release/reversal failures, and webhook
 * delivery control (delay, duplicate, reorder) through {@link MockPaymentProvider.takeWebhooks}.
 *
 * Webhooks: JSON `{id, event, createdAt, data}` signed as HMAC-SHA256(webhookSecret,
 * `${timestamp}.${rawBody}`) in `x-mock-signature`, with `x-mock-event-id` / `x-mock-timestamp`.
 * Payloads embed the entities, so a second process (the worker) can learn state it did not
 * create (`hint`), exactly like a real provider's API would answer.
 */
export interface MockWebhookDelivery {
  eventId: string;
  eventType: string;
  rawBody: Buffer;
  headers: Record<string, string>;
}

export interface MockProviderOptions {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  now?: () => Date;
  /** Max webhook age accepted by `verifyWebhook` (default 5 minutes, §6.8). */
  webhookToleranceSec?: number;
}

/** Entities for {@link MockPaymentProvider.adopt}. */
export interface MockAdoptInput {
  payments?: readonly ProviderPayment[];
  transfers?: readonly ProviderTransfer[];
  /** `idempotencyKey`: the key the refund was created with, so a retried `createRefund` returns it instead of refunding twice. */
  refunds?: ReadonlyArray<ProviderRefund & { idempotencyKey?: string | null }>;
}

interface MockOrder {
  id: string;
  amountMinor: bigint;
  currency: string;
  receipt: string;
  notes: Record<string, string>;
  transfers: TransferPlanLine[];
  attempts: number;
  status: 'created' | 'attempted' | 'paid';
}

interface MockDispute {
  id: string;
  paymentId: string;
  amountMinor: bigint;
  reasonCode: string;
  respondBy: Date;
  status: 'open' | 'won' | 'lost';
}

type RefundFailureMode = 'throw' | 'webhook';

const json = (value: unknown) => JSON.stringify(value, (_key, v: unknown) => (typeof v === 'bigint' ? v.toString() : v));

export class MockPaymentProvider implements PaymentProviderPort {
  readonly name = 'mock';
  readonly publishableKeyId: string;
  private readonly orders = new Map<string, MockOrder>();
  private readonly payments = new Map<string, ProviderPayment>();
  private readonly transfers = new Map<string, ProviderTransfer>();
  private readonly refunds = new Map<string, ProviderRefund>();
  private readonly refundsByKey = new Map<string, string>();
  private readonly accounts = new Map<string, ProviderLinkedAccountResult & { referenceId: string }>();
  private readonly disputes = new Map<string, MockDispute>();
  private readonly pending: MockWebhookDelivery[] = [];
  private sequence = 0;
  /** Every port call, for assertions (`{method, args}`). */
  readonly calls: Array<{ method: string; args: unknown }> = [];

  /** Scripted behaviour for the next calls. */
  readonly script = {
    refundFailures: [] as RefundFailureMode[],
    /** `processed` (sync, default) or `pending` (completes via webhook / `completePendingRefunds`). */
    refundMode: 'processed' as 'processed' | 'pending',
    releaseFailures: 0,
    reverseFailures: 0,
    orderFailures: 0,
    linkedAccountStatus: 'ACTIVATED' as ProviderLinkedAccountStatus,
    feeBps: 200,
    feeTaxBps: 1800,
  };

  constructor(private readonly options: MockProviderOptions) {
    this.publishableKeyId = options.keyId;
  }

  private now(): Date {
    return this.options.now ? this.options.now() : new Date();
  }

  private record(method: string, args: unknown): void {
    this.calls.push({ method, args });
  }

  // ---------------------------------------------------------------- scripting helpers

  failNextRefunds(count: number, mode: RefundFailureMode = 'throw'): void {
    for (let i = 0; i < count; i += 1) this.script.refundFailures.push(mode);
  }

  /** Drains queued webhook deliveries (the caller decides to deliver, delay, duplicate or reorder them). */
  takeWebhooks(): MockWebhookDelivery[] {
    return this.pending.splice(0, this.pending.length);
  }

  peekWebhooks(): readonly MockWebhookDelivery[] {
    return this.pending;
  }

  /** Buyer completes (or fails) checkout for an order: creates the payment and, on success, its on-hold transfers. */
  simulatePayment(
    providerOrderId: string,
    input: { outcome: 'success' | 'declined'; method?: string; instrumentRef?: string } = { outcome: 'success' },
  ): { payment: ProviderPayment; signature: string; deliveries: MockWebhookDelivery[] } {
    const order = this.orders.get(providerOrderId);
    if (!order) throw new ProviderError('ORDER_NOT_FOUND', `Unknown order ${providerOrderId}`, false, 404);
    order.attempts += 1;
    order.status = 'attempted';
    const paymentId = `pay_mock_${providerOrderId.slice(-12)}_${order.attempts}`;
    const success = input.outcome === 'success';
    const fee = success ? (order.amountMinor * BigInt(this.script.feeBps)) / 10_000n : null;
    const payment: ProviderPayment = {
      providerPaymentId: paymentId,
      providerOrderId,
      amountMinor: order.amountMinor,
      amountRefundedMinor: 0n,
      currency: order.currency,
      status: success ? 'captured' : 'failed',
      method: input.method ?? 'upi',
      instrumentRef: input.instrumentRef ?? `buyer-${providerOrderId.slice(-6)}@upi`,
      capturedAt: success ? this.now() : null,
      failureCode: success ? null : 'PAYMENT_DECLINED',
      feeMinor: fee,
      taxMinor: fee === null ? null : (fee * BigInt(this.script.feeTaxBps)) / 10_000n,
    };
    this.payments.set(paymentId, payment);
    const deliveries: MockWebhookDelivery[] = [];
    if (success) {
      order.status = 'paid';
      const transfers = order.transfers.map((line) => {
        const transfer: ProviderTransfer = {
          providerTransferId: `trf_mock_${paymentId.slice(9)}_${line.tranche}`,
          providerPaymentId: paymentId,
          linkedAccountRef: line.linkedAccountRef,
          amountMinor: line.amountMinor,
          amountReversedMinor: 0n,
          onHold: true,
          status: 'processed',
          tranche: line.tranche,
          settlementId: null,
        };
        this.transfers.set(transfer.providerTransferId, transfer);
        return transfer;
      });
      deliveries.push(this.queue('payment.authorized', { payment: { ...payment, status: 'authorized', capturedAt: null } }));
      deliveries.push(this.queue('payment.captured', { payment, transfers }));
    } else {
      deliveries.push(this.queue('payment.failed', { payment }));
    }
    const signature = hmacSha256Hex(this.options.keySecret, `${providerOrderId}|${paymentId}`);
    return { payment, signature, deliveries };
  }

  /** Card network dispute on a captured payment. */
  openDispute(providerPaymentId: string, input: { amountMinor?: bigint; reasonCode?: string; respondBy?: Date } = {}): {
    disputeId: string;
    delivery: MockWebhookDelivery;
  } {
    const payment = this.requirePayment(providerPaymentId);
    this.sequence += 1;
    const dispute: MockDispute = {
      // Derived from the (unique) payment id: stable within a run, never reused across runs.
      id: `disp_mock_${sha256Hex(`${providerPaymentId}:${this.sequence}`).slice(0, 14)}`,
      paymentId: providerPaymentId,
      amountMinor: input.amountMinor ?? payment.amountMinor,
      reasonCode: input.reasonCode ?? 'goods_not_received',
      respondBy: input.respondBy ?? new Date(this.now().getTime() + 3 * 86_400_000),
      status: 'open',
    };
    this.disputes.set(dispute.id, dispute);
    return { disputeId: dispute.id, delivery: this.queue('dispute.created', { payment, dispute }) };
  }

  resolveDispute(disputeId: string, outcome: 'won' | 'lost'): MockWebhookDelivery {
    const dispute = this.disputes.get(disputeId);
    if (!dispute) throw new ProviderError('DISPUTE_NOT_FOUND', `Unknown dispute ${disputeId}`, false, 404);
    dispute.status = outcome;
    return this.queue(outcome === 'won' ? 'dispute.won' : 'dispute.lost', { payment: this.requirePayment(dispute.paymentId), dispute });
  }

  /** Completes refunds left `pending` by `script.refundMode = 'pending'`. */
  completePendingRefunds(outcome: 'processed' | 'failed' = 'processed'): MockWebhookDelivery[] {
    const out: MockWebhookDelivery[] = [];
    for (const refund of this.refunds.values()) {
      if (refund.status !== 'pending') continue;
      refund.status = outcome;
      if (outcome === 'processed') refund.arn = `ARN${refund.providerRefundId.slice(-10).toUpperCase()}`;
      else {
        refund.failureReason = 'BANK_REJECTED';
        const payment = this.requirePayment(refund.providerPaymentId);
        payment.amountRefundedMinor -= refund.amountMinor;
        if (payment.status === 'refunded') payment.status = 'captured';
      }
      out.push(this.queue(outcome === 'processed' ? 'refund.processed' : 'refund.failed', { refund, payment: this.requirePayment(refund.providerPaymentId) }));
    }
    return out;
  }

  /** Marks released transfers as settled to the seller's bank (emits `transfer.settled`). */
  settleReleasedTransfers(): MockWebhookDelivery[] {
    const out: MockWebhookDelivery[] = [];
    for (const transfer of this.transfers.values()) {
      if (transfer.onHold || transfer.status === 'settled' || transfer.status === 'reversed') continue;
      transfer.status = 'settled';
      transfer.settlementId = `setl_mock_${transfer.providerTransferId.slice(-8)}`;
      out.push(this.queue('transfer.settled', { transfers: [transfer] }));
    }
    return out;
  }

  /** Test hook: force provider-side state to diverge (reconciliation tests). */
  tamperTransfer(providerTransferId: string, patch: Partial<ProviderTransfer>): void {
    const transfer = this.transfers.get(providerTransferId);
    if (transfer) Object.assign(transfer, patch);
  }

  /**
   * Adopts provider-side entities this process did not create, keeping the ones it already knows.
   * Local dev runs one mock per process and loses it on every restart; `hydrateMockProvider`
   * replays our own records through this so a restarted API or worker can still release, reverse
   * and refund what was captured before. Returns how many entities were new.
   */
  adopt(entities: MockAdoptInput): { payments: number; transfers: number; refunds: number } {
    const adopted = { payments: 0, transfers: 0, refunds: 0 };
    for (const payment of entities.payments ?? []) {
      if (this.payments.has(payment.providerPaymentId)) continue;
      this.payments.set(payment.providerPaymentId, { ...payment });
      adopted.payments += 1;
    }
    for (const transfer of entities.transfers ?? []) {
      if (this.transfers.has(transfer.providerTransferId)) continue;
      this.transfers.set(transfer.providerTransferId, { ...transfer });
      adopted.transfers += 1;
    }
    for (const { idempotencyKey, ...refund } of entities.refunds ?? []) {
      if (this.refunds.has(refund.providerRefundId)) continue;
      this.refunds.set(refund.providerRefundId, refund);
      if (idempotencyKey && !this.refundsByKey.has(idempotencyKey)) this.refundsByKey.set(idempotencyKey, refund.providerRefundId);
      adopted.refunds += 1;
    }
    return adopted;
  }

  transfersOf(providerPaymentId: string): ProviderTransfer[] {
    return [...this.transfers.values()].filter((t) => t.providerPaymentId === providerPaymentId).map((t) => ({ ...t }));
  }

  // ---------------------------------------------------------------- PaymentProviderPort

  async createOrder(input: CreateOrderInput): Promise<ProviderOrder> {
    this.record('createOrder', input);
    if (this.script.orderFailures > 0) {
      this.script.orderFailures -= 1;
      throw new ProviderError('SERVER_ERROR', 'Mock order creation failed', true, 502);
    }
    const planned = input.transfers.reduce((acc, t) => acc + t.amountMinor, 0n);
    if (input.transfers.length > 0 && planned !== input.amountMinor) {
      throw new ProviderError('BAD_REQUEST_ERROR', 'Transfer amounts must add up to the order amount', false, 400);
    }
    const id = `order_mock_${sha256Hex(input.idempotencyKey).slice(0, 14)}`;
    const existing = this.orders.get(id);
    if (existing) return { providerOrderId: id, amountMinor: existing.amountMinor, currency: existing.currency, status: existing.status };
    this.orders.set(id, {
      id,
      amountMinor: input.amountMinor,
      currency: input.currency,
      receipt: input.receipt,
      notes: { ...input.notes },
      transfers: input.transfers.map((t) => ({ ...t })),
      attempts: 0,
      status: 'created',
    });
    return { providerOrderId: id, amountMinor: input.amountMinor, currency: input.currency, status: 'created' };
  }

  verifyPaymentSignature(input: { providerOrderId: string; providerPaymentId: string; signature: string }): boolean {
    const expected = hmacSha256Hex(this.options.keySecret, `${input.providerOrderId}|${input.providerPaymentId}`);
    return safeEqual(expected, input.signature);
  }

  async fetchPayment(providerPaymentId: string, hint?: ParsedPaymentEvent): Promise<ProviderPayment> {
    this.record('fetchPayment', { providerPaymentId });
    if (hint) this.learn(hint);
    return { ...this.requirePayment(providerPaymentId) };
  }

  async listOrderPayments(providerOrderId: string): Promise<ProviderPayment[]> {
    this.record('listOrderPayments', { providerOrderId });
    return [...this.payments.values()].filter((p) => p.providerOrderId === providerOrderId).map((p) => ({ ...p }));
  }

  async capturePayment(providerPaymentId: string, amountMinor: bigint): Promise<ProviderPayment> {
    this.record('capturePayment', { providerPaymentId, amountMinor });
    const payment = this.requirePayment(providerPaymentId);
    if (payment.status === 'authorized') {
      payment.status = 'captured';
      payment.capturedAt = this.now();
    }
    return { ...payment };
  }

  async listPaymentTransfers(providerPaymentId: string, hint?: ParsedPaymentEvent): Promise<ProviderTransfer[]> {
    this.record('listPaymentTransfers', { providerPaymentId });
    if (hint) this.learn(hint);
    return this.transfersOf(providerPaymentId);
  }

  async fetchTransfer(providerTransferId: string): Promise<ProviderTransfer> {
    this.record('fetchTransfer', { providerTransferId });
    return { ...this.requireTransfer(providerTransferId) };
  }

  async releaseTransfer(providerTransferId: string): Promise<ProviderTransfer> {
    this.record('releaseTransfer', { providerTransferId });
    if (this.script.releaseFailures > 0) {
      this.script.releaseFailures -= 1;
      throw new ProviderError('SERVER_ERROR', 'Mock hold release failed', true, 502);
    }
    const transfer = this.requireTransfer(providerTransferId);
    if (transfer.status === 'reversed') throw new ProviderError('BAD_REQUEST_ERROR', 'Transfer is reversed', false, 400);
    transfer.onHold = false;
    return { ...transfer };
  }

  async reverseTransfer(input: { providerTransferId: string; amountMinor: bigint; idempotencyKey: string }): Promise<ProviderTransfer> {
    this.record('reverseTransfer', input);
    if (this.script.reverseFailures > 0) {
      this.script.reverseFailures -= 1;
      throw new ProviderError('SERVER_ERROR', 'Mock reversal failed', true, 502);
    }
    const transfer = this.requireTransfer(input.providerTransferId);
    const remaining = transfer.amountMinor - transfer.amountReversedMinor;
    if (input.amountMinor <= 0n || input.amountMinor > remaining) {
      throw new ProviderError('BAD_REQUEST_ERROR', 'Reversal amount exceeds the transfer balance', false, 400);
    }
    transfer.amountReversedMinor += input.amountMinor;
    transfer.status = transfer.amountReversedMinor === transfer.amountMinor ? 'reversed' : 'partially_reversed';
    return { ...transfer };
  }

  async createRefund(input: CreateRefundInput): Promise<ProviderRefund> {
    this.record('createRefund', input);
    const existingId = this.refundsByKey.get(input.idempotencyKey);
    if (existingId) return { ...this.refunds.get(existingId)! };
    const failure = this.script.refundFailures.shift();
    if (failure === 'throw') throw new ProviderError('BAD_REQUEST_ERROR', 'Mock refund rejected by the bank', true, 400);
    const payment = this.requirePayment(input.providerPaymentId);
    if (payment.status !== 'captured' && payment.status !== 'refunded') {
      throw new ProviderError('BAD_REQUEST_ERROR', 'Payment is not captured', false, 400);
    }
    if (payment.amountRefundedMinor + input.amountMinor > payment.amountMinor) {
      throw new ProviderError('BAD_REQUEST_ERROR', 'Refund exceeds the captured amount', false, 400);
    }
    this.sequence += 1;
    const refund: ProviderRefund = {
      providerRefundId: `rfnd_mock_${sha256Hex(input.idempotencyKey).slice(0, 12)}`,
      providerPaymentId: input.providerPaymentId,
      amountMinor: input.amountMinor,
      status: failure === 'webhook' ? 'pending' : this.script.refundMode,
      arn: null,
      refundRef: input.refundRef,
      failureReason: null,
    };
    this.refunds.set(refund.providerRefundId, refund);
    this.refundsByKey.set(input.idempotencyKey, refund.providerRefundId);
    if (failure === 'webhook') {
      // Accepted by the API, rejected by the bank later: nothing is reversed or refunded.
      refund.status = 'failed';
      refund.failureReason = 'BANK_REJECTED';
      this.queue('refund.failed', { refund, payment });
      return { ...refund, status: 'pending', failureReason: null };
    }
    if (input.reverseAll) {
      // Reverses what is still held for the payment; released transfers are already the seller's.
      for (const transfer of this.transfers.values()) {
        if (transfer.providerPaymentId !== input.providerPaymentId || !transfer.onHold) continue;
        transfer.amountReversedMinor = transfer.amountMinor;
        transfer.status = 'reversed';
      }
    }
    payment.amountRefundedMinor += input.amountMinor;
    if (payment.amountRefundedMinor === payment.amountMinor) payment.status = 'refunded';
    if (refund.status === 'processed') refund.arn = `ARN${refund.providerRefundId.slice(-10).toUpperCase()}`;
    this.queue(refund.status === 'processed' ? 'refund.processed' : 'refund.created', { refund, payment });
    return { ...refund };
  }

  async listRefunds(providerPaymentId: string): Promise<ProviderRefund[]> {
    this.record('listRefunds', { providerPaymentId });
    return [...this.refunds.values()].filter((r) => r.providerPaymentId === providerPaymentId).map((r) => ({ ...r }));
  }

  async fetchRefund(providerRefundId: string): Promise<ProviderRefund> {
    const refund = this.refunds.get(providerRefundId);
    if (!refund) throw new ProviderError('NOT_FOUND', `Unknown refund ${providerRefundId}`, false, 404);
    return { ...refund };
  }

  async createLinkedAccount(input: CreateLinkedAccountInput): Promise<ProviderLinkedAccountResult> {
    this.record('createLinkedAccount', { referenceId: input.referenceId });
    const id = `acc_mock_${sha256Hex(input.referenceId).slice(0, 14)}`;
    const existing = this.accounts.get(id);
    if (existing) return { providerAccountId: id, status: existing.status };
    const account = { providerAccountId: id, status: this.script.linkedAccountStatus, referenceId: input.referenceId };
    this.accounts.set(id, account);
    return { providerAccountId: id, status: account.status };
  }

  async fetchLinkedAccount(providerAccountId: string): Promise<ProviderLinkedAccountResult> {
    const account = this.accounts.get(providerAccountId);
    if (!account) throw new ProviderError('NOT_FOUND', `Unknown linked account ${providerAccountId}`, false, 404);
    return { providerAccountId, status: account.status };
  }

  setLinkedAccountStatus(providerAccountId: string, status: ProviderLinkedAccountStatus): MockWebhookDelivery {
    const account = this.accounts.get(providerAccountId) ?? { providerAccountId, status, referenceId: providerAccountId };
    account.status = status;
    this.accounts.set(providerAccountId, account);
    return this.queue('account.status_changed', { account: { providerAccountId, status } });
  }

  verifyWebhook(input: { rawBody: Buffer; headers: Readonly<Record<string, string | string[] | undefined>>; now: Date }): WebhookVerification {
    const signature = headerValue(input.headers, 'x-mock-signature');
    const timestamp = headerValue(input.headers, 'x-mock-timestamp');
    const eventId = headerValue(input.headers, 'x-mock-event-id');
    if (!signature || !timestamp || !eventId) return { valid: false, eventId, eventType: null, reason: 'MISSING_HEADERS' };
    const expected = hmacSha256Hex(this.options.webhookSecret, `${timestamp}.${input.rawBody.toString('utf8')}`);
    if (!safeEqual(expected, signature)) return { valid: false, eventId, eventType: null, reason: 'BAD_SIGNATURE' };
    const ageSec = Math.abs(input.now.getTime() / 1000 - Number(timestamp));
    if (!Number.isFinite(ageSec) || ageSec > (this.options.webhookToleranceSec ?? 300)) {
      return { valid: false, eventId, eventType: null, reason: 'STALE' };
    }
    let eventType: string | null = null;
    try {
      const parsed = JSON.parse(input.rawBody.toString('utf8')) as { id?: unknown; event?: unknown };
      if (parsed.id !== eventId) return { valid: false, eventId, eventType: null, reason: 'EVENT_ID_MISMATCH' };
      eventType = typeof parsed.event === 'string' ? parsed.event : null;
    } catch {
      return { valid: false, eventId, eventType: null, reason: 'MALFORMED' };
    }
    return { valid: true, eventId, eventType };
  }

  parseWebhook(rawBody: Buffer): ParsedPaymentEvent {
    const body = JSON.parse(rawBody.toString('utf8')) as {
      event: string;
      createdAt: string;
      data: {
        payment?: Record<string, unknown>;
        transfers?: Array<Record<string, unknown>>;
        refund?: Record<string, unknown>;
        dispute?: Record<string, unknown>;
        account?: Record<string, unknown>;
      };
    };
    const event = emptyParsedEvent(body.event, new Date(body.createdAt));
    const payment = body.data.payment ? reviveMockPayment(body.data.payment) : undefined;
    const transfers = body.data.transfers?.map(reviveMockTransfer);
    const refund = body.data.refund ? reviveMockRefund(body.data.refund) : undefined;
    event.hint = { ...(payment ? { payment } : {}), ...(transfers ? { transfers } : {}), ...(refund ? { refund } : {}) };
    event.providerPaymentId = payment?.providerPaymentId ?? refund?.providerPaymentId ?? transfers?.[0]?.providerPaymentId ?? null;
    event.providerOrderId = payment?.providerOrderId ?? null;
    const known: Record<string, ParsedEventType> = {
      'payment.authorized': 'payment.authorized',
      'payment.captured': 'payment.captured',
      'payment.failed': 'payment.failed',
      'refund.processed': 'refund.processed',
      'refund.failed': 'refund.failed',
      'transfer.processed': 'transfer.processed',
      'transfer.settled': 'transfer.settled',
      'transfer.failed': 'transfer.failed',
      'dispute.created': 'dispute.created',
      'dispute.won': 'dispute.won',
      'dispute.lost': 'dispute.lost',
      'account.status_changed': 'account.status_changed',
    };
    event.type = known[body.event] ?? 'ignored';
    if (payment) {
      event.amountMinor = payment.amountMinor;
      event.failureCode = payment.failureCode;
    }
    if (refund) {
      event.providerRefundId = refund.providerRefundId;
      event.refundRef = refund.refundRef;
      event.amountMinor = refund.amountMinor;
      event.arn = refund.arn;
      event.failureCode = refund.failureReason;
    }
    if (transfers?.[0]) event.providerTransferId = transfers[0].providerTransferId;
    if (body.data.dispute) {
      event.providerDisputeId = String(body.data.dispute.id);
      event.amountMinor = BigInt(String(body.data.dispute.amountMinor));
      event.disputeReasonCode = String(body.data.dispute.reasonCode);
      event.disputeRespondBy = new Date(String(body.data.dispute.respondBy));
    }
    if (body.data.account) {
      event.providerAccountId = String(body.data.account.providerAccountId);
      event.accountStatus = String(body.data.account.status) as ProviderLinkedAccountStatus;
    }
    return event;
  }

  // ---------------------------------------------------------------- internals

  /** Signs and queues a webhook delivery (also used by the API's dev mock-payment endpoint). */
  queue(eventType: string, data: Record<string, unknown>): MockWebhookDelivery {
    this.sequence += 1;
    const id = `evt_mock_${sha256Hex(`${eventType}:${this.sequence}:${json(data)}`).slice(0, 20)}`;
    const rawBody = Buffer.from(json({ id, event: eventType, createdAt: this.now().toISOString(), data }), 'utf8');
    const timestamp = String(Math.floor(this.now().getTime() / 1000));
    const delivery: MockWebhookDelivery = {
      eventId: id,
      eventType,
      rawBody,
      headers: {
        'content-type': 'application/json',
        'x-mock-event-id': id,
        'x-mock-timestamp': timestamp,
        'x-mock-signature': hmacSha256Hex(this.options.webhookSecret, `${timestamp}.${rawBody.toString('utf8')}`),
      },
    };
    this.pending.push(delivery);
    return delivery;
  }

  /** Adopts entities carried by a verified webhook (cross-process local dev). */
  private learn(hint: ParsedPaymentEvent): void {
    const { payment, transfers, refund } = hint.hint;
    this.adopt({ payments: payment ? [payment] : [], transfers: transfers ?? [], refunds: refund ? [refund] : [] });
  }

  private requirePayment(id: string): ProviderPayment {
    const payment = this.payments.get(id);
    if (!payment) throw new ProviderError('NOT_FOUND', `Unknown payment ${id}`, false, 404);
    return payment;
  }

  private requireTransfer(id: string): ProviderTransfer {
    const transfer = this.transfers.get(id);
    if (!transfer) throw new ProviderError('NOT_FOUND', `Unknown transfer ${id}`, false, 404);
    return transfer;
  }
}

const big = (value: unknown): bigint => BigInt(String(value ?? '0'));
const dateOrNull = (value: unknown): Date | null => (value ? new Date(String(value)) : null);
const strOrNull = (value: unknown): string | null => (value === null || value === undefined ? null : String(value));

function reviveMockPayment(raw: Record<string, unknown>): ProviderPayment {
  return {
    providerPaymentId: String(raw.providerPaymentId),
    providerOrderId: strOrNull(raw.providerOrderId),
    amountMinor: big(raw.amountMinor),
    amountRefundedMinor: big(raw.amountRefundedMinor),
    currency: String(raw.currency ?? 'INR'),
    status: String(raw.status) as ProviderPayment['status'],
    method: strOrNull(raw.method),
    instrumentRef: strOrNull(raw.instrumentRef),
    capturedAt: dateOrNull(raw.capturedAt),
    failureCode: strOrNull(raw.failureCode),
    feeMinor: raw.feeMinor === null || raw.feeMinor === undefined ? null : big(raw.feeMinor),
    taxMinor: raw.taxMinor === null || raw.taxMinor === undefined ? null : big(raw.taxMinor),
  };
}

function reviveMockTransfer(raw: Record<string, unknown>): ProviderTransfer {
  return {
    providerTransferId: String(raw.providerTransferId),
    providerPaymentId: String(raw.providerPaymentId),
    linkedAccountRef: String(raw.linkedAccountRef),
    amountMinor: big(raw.amountMinor),
    amountReversedMinor: big(raw.amountReversedMinor),
    onHold: Boolean(raw.onHold),
    status: String(raw.status) as ProviderTransfer['status'],
    tranche: (strOrNull(raw.tranche) as Tranche | null) ?? null,
    settlementId: strOrNull(raw.settlementId),
  };
}

function reviveMockRefund(raw: Record<string, unknown>): ProviderRefund {
  return {
    providerRefundId: String(raw.providerRefundId),
    providerPaymentId: String(raw.providerPaymentId),
    amountMinor: big(raw.amountMinor),
    status: String(raw.status) as ProviderRefund['status'],
    arn: strOrNull(raw.arn),
    refundRef: strOrNull(raw.refundRef),
    failureReason: strOrNull(raw.failureReason),
  };
}

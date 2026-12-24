import { hmacSha256Hex, safeEqual } from '../crypto.js';
import {
  type CreateLinkedAccountInput,
  type CreateOrderInput,
  type CreateRefundInput,
  emptyParsedEvent,
  headerValue,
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
  type WebhookVerification,
} from './port.js';

/**
 * Razorpay Route adapter (Plan 02 §6.3), written against Razorpay's documented REST API:
 * Orders (order-level `transfers` with `on_hold`), Payments, Transfers (`PATCH on_hold`,
 * reversals), Refunds (`reverse_all`), Route linked accounts (`/v2/accounts`, product config) and
 * webhooks (`X-Razorpay-Signature` = HMAC-SHA256(webhook secret, raw body)).
 *
 * Uses an injectable `fetch` so it is unit-tested with recorded fixtures; it is never exercised
 * over the network from this repository.
 */
export interface RazorpayRouteOptions {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

type Json = Record<string, unknown>;

const TRANCHE_NOTE = 'hl_tranche';

const str = (value: unknown): string | null => (value === null || value === undefined || value === '' ? null : String(value));
const big = (value: unknown): bigint => (value === null || value === undefined ? 0n : BigInt(Math.trunc(Number(value))));
const bigOrNull = (value: unknown): bigint | null => (value === null || value === undefined ? null : big(value));
const unixDate = (value: unknown): Date | null => (typeof value === 'number' ? new Date(value * 1000) : null);

export class RazorpayRouteProvider implements PaymentProviderPort {
  readonly name = 'razorpay';
  readonly publishableKeyId: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: RazorpayRouteOptions) {
    this.publishableKeyId = options.keyId;
    this.baseUrl = (options.baseUrl ?? 'https://api.razorpay.com').replace(/\/+$/, '');
    this.fetchImpl = options.fetch ?? fetch;
  }

  // ---------------------------------------------------------------- HTTP

  private async request<T extends Json>(method: 'GET' | 'POST' | 'PATCH', path: string, body?: Json): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.options.timeoutMs ?? 15_000);
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Basic ${Buffer.from(`${this.options.keyId}:${this.options.keySecret}`).toString('base64')}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal,
      });
    } catch (error) {
      throw new ProviderError('NETWORK_ERROR', `Razorpay ${method} ${path} failed: ${(error as Error).message}`, true, null);
    } finally {
      clearTimeout(timer);
    }
    const text = await response.text();
    let parsed: Json = {};
    try {
      parsed = text ? (JSON.parse(text) as Json) : {};
    } catch {
      parsed = {};
    }
    if (!response.ok) {
      const error = (parsed.error ?? {}) as Json;
      const code = str(error.code) ?? `HTTP_${response.status}`;
      const retryable = response.status >= 500 || response.status === 429;
      throw new ProviderError(code, `Razorpay ${method} ${path}: ${str(error.description) ?? response.statusText}`, retryable, response.status);
    }
    return parsed as T;
  }

  // ---------------------------------------------------------------- mapping

  private mapPayment(raw: Json): ProviderPayment {
    const status = str(raw.status) ?? 'created';
    return {
      providerPaymentId: String(raw.id),
      providerOrderId: str(raw.order_id),
      amountMinor: big(raw.amount),
      amountRefundedMinor: big(raw.amount_refunded),
      currency: str(raw.currency) ?? 'INR',
      status: (['created', 'authorized', 'captured', 'refunded', 'failed'].includes(status) ? status : 'created') as ProviderPayment['status'],
      method: str(raw.method),
      instrumentRef: str(raw.vpa) ?? str(raw.card_id) ?? str(raw.token_id) ?? str(raw.wallet) ?? str(raw.bank),
      capturedAt: raw.captured === true || status === 'captured' || status === 'refunded' ? unixDate(raw.created_at) : null,
      failureCode: str(raw.error_code),
      feeMinor: bigOrNull(raw.fee),
      taxMinor: bigOrNull(raw.tax),
    };
  }

  private mapTransfer(raw: Json): ProviderTransfer {
    const notes = (raw.notes ?? {}) as Json;
    const tranche = str(notes[TRANCHE_NOTE]);
    const status = str(raw.status) ?? 'created';
    return {
      providerTransferId: String(raw.id),
      providerPaymentId: String(raw.source ?? ''),
      linkedAccountRef: String(raw.recipient ?? ''),
      amountMinor: big(raw.amount),
      amountReversedMinor: big(raw.amount_reversed),
      onHold: raw.on_hold === true || raw.on_hold === 1,
      status: (['created', 'pending', 'processed', 'settled', 'failed', 'reversed', 'partially_reversed'].includes(status)
        ? status
        : 'created') as ProviderTransfer['status'],
      tranche: tranche === 'A' || tranche === 'B' || tranche === 'C' ? (tranche as Tranche) : null,
      settlementId: str(raw.recipient_settlement_id),
    };
  }

  private mapRefund(raw: Json): ProviderRefund {
    const notes = (raw.notes ?? {}) as Json;
    const acquirer = (raw.acquirer_data ?? {}) as Json;
    const status = str(raw.status) ?? 'pending';
    return {
      providerRefundId: String(raw.id),
      providerPaymentId: String(raw.payment_id ?? ''),
      amountMinor: big(raw.amount),
      status: (status === 'processed' || status === 'failed' ? status : 'pending') as ProviderRefund['status'],
      arn: str(acquirer.arn) ?? str(acquirer.rrn),
      refundRef: str(notes.hl_refund_id) ?? str(raw.receipt),
      failureReason: status === 'failed' ? (str(raw.error_description) ?? 'REFUND_FAILED') : null,
    };
  }

  private mapAccountStatus(status: unknown): ProviderLinkedAccountStatus {
    switch (str(status)) {
      case 'activated':
        return 'ACTIVATED';
      case 'under_review':
        return 'UNDER_REVIEW';
      case 'needs_clarification':
        return 'NEEDS_CLARIFICATION';
      case 'suspended':
      case 'rejected':
        return 'SUSPENDED';
      default:
        return 'CREATED';
    }
  }

  // ---------------------------------------------------------------- port

  async createOrder(input: CreateOrderInput): Promise<ProviderOrder> {
    const order = await this.request<Json>('POST', '/v1/orders', {
      amount: Number(input.amountMinor),
      currency: input.currency,
      receipt: input.receipt.slice(0, 40),
      notes: { ...input.notes, hl_idempotency_key: input.idempotencyKey.slice(0, 250) },
      ...(input.transfers.length > 0
        ? {
            transfers: input.transfers.map((line) => ({
              account: line.linkedAccountRef,
              amount: Number(line.amountMinor),
              currency: input.currency,
              notes: { [TRANCHE_NOTE]: line.tranche, hl_preorder_id: input.notes.preorderId ?? '' },
              linked_account_notes: [TRANCHE_NOTE],
              on_hold: 1,
            })),
          }
        : {}),
    });
    const status = str(order.status);
    return {
      providerOrderId: String(order.id),
      amountMinor: big(order.amount),
      currency: str(order.currency) ?? input.currency,
      status: status === 'paid' ? 'paid' : status === 'attempted' ? 'attempted' : 'created',
    };
  }

  verifyPaymentSignature(input: { providerOrderId: string; providerPaymentId: string; signature: string }): boolean {
    const expected = hmacSha256Hex(this.options.keySecret, `${input.providerOrderId}|${input.providerPaymentId}`);
    return safeEqual(expected, input.signature);
  }

  async fetchPayment(providerPaymentId: string): Promise<ProviderPayment> {
    return this.mapPayment(await this.request<Json>('GET', `/v1/payments/${encodeURIComponent(providerPaymentId)}`));
  }

  async listOrderPayments(providerOrderId: string): Promise<ProviderPayment[]> {
    const body = await this.request<{ items?: Json[] }>('GET', `/v1/orders/${encodeURIComponent(providerOrderId)}/payments`);
    return (body.items ?? []).map((item) => this.mapPayment(item));
  }

  async capturePayment(providerPaymentId: string, amountMinor: bigint, currency: string): Promise<ProviderPayment> {
    return this.mapPayment(
      await this.request<Json>('POST', `/v1/payments/${encodeURIComponent(providerPaymentId)}/capture`, {
        amount: Number(amountMinor),
        currency,
      }),
    );
  }

  async listPaymentTransfers(providerPaymentId: string): Promise<ProviderTransfer[]> {
    const body = await this.request<{ items?: Json[] }>('GET', `/v1/payments/${encodeURIComponent(providerPaymentId)}/transfers`);
    return (body.items ?? []).map((item) => this.mapTransfer(item));
  }

  async fetchTransfer(providerTransferId: string): Promise<ProviderTransfer> {
    return this.mapTransfer(await this.request<Json>('GET', `/v1/transfers/${encodeURIComponent(providerTransferId)}`));
  }

  async releaseTransfer(providerTransferId: string): Promise<ProviderTransfer> {
    return this.mapTransfer(await this.request<Json>('PATCH', `/v1/transfers/${encodeURIComponent(providerTransferId)}`, { on_hold: 0 }));
  }

  async reverseTransfer(input: { providerTransferId: string; amountMinor: bigint; idempotencyKey: string }): Promise<ProviderTransfer> {
    await this.request<Json>('POST', `/v1/transfers/${encodeURIComponent(input.providerTransferId)}/reversals`, {
      amount: Number(input.amountMinor),
      notes: { hl_idempotency_key: input.idempotencyKey.slice(0, 250) },
    });
    return this.fetchTransfer(input.providerTransferId);
  }

  async createRefund(input: CreateRefundInput): Promise<ProviderRefund> {
    return this.mapRefund(
      await this.request<Json>('POST', `/v1/payments/${encodeURIComponent(input.providerPaymentId)}/refund`, {
        amount: Number(input.amountMinor),
        speed: input.speed,
        receipt: input.refundRef.slice(0, 40),
        notes: { hl_refund_id: input.refundRef, hl_idempotency_key: input.idempotencyKey.slice(0, 250) },
        ...(input.reverseAll ? { reverse_all: 1 } : {}),
      }),
    );
  }

  async listRefunds(providerPaymentId: string): Promise<ProviderRefund[]> {
    const body = await this.request<{ items?: Json[] }>('GET', `/v1/payments/${encodeURIComponent(providerPaymentId)}/refunds`);
    return (body.items ?? []).map((item) => this.mapRefund(item));
  }

  async fetchRefund(providerRefundId: string): Promise<ProviderRefund> {
    return this.mapRefund(await this.request<Json>('GET', `/v1/refunds/${encodeURIComponent(providerRefundId)}`));
  }

  async createLinkedAccount(input: CreateLinkedAccountInput): Promise<ProviderLinkedAccountResult> {
    if (!input.bank.accountNumber) {
      throw new ProviderError('BANK_DETAILS_UNAVAILABLE', 'The payout bank account number is required to configure Route settlements', false, null);
    }
    const account = await this.request<Json>('POST', '/v2/accounts', {
      email: input.email,
      phone: input.phone.replace(/^\+91/, ''),
      type: 'route',
      reference_id: input.referenceId.slice(0, 512),
      legal_business_name: input.legalName,
      business_type: input.businessType,
      contact_name: input.contactName,
      profile: { category: 'ecommerce', subcategory: 'ecommerce_marketplace' },
      legal_info: { ...(input.pan ? { pan: input.pan } : {}), ...(input.gstin ? { gst: input.gstin } : {}) },
    });
    const accountId = String(account.id);
    const product = await this.request<Json>('POST', `/v2/accounts/${encodeURIComponent(accountId)}/products`, {
      product_name: 'route',
      tnc_accepted: true,
    });
    const configured = await this.request<Json>(
      'PATCH',
      `/v2/accounts/${encodeURIComponent(accountId)}/products/${encodeURIComponent(String(product.id))}`,
      {
        settlements: { account_number: input.bank.accountNumber, ifsc_code: input.bank.ifsc, beneficiary_name: input.bank.holderName },
        tnc_accepted: true,
      },
    );
    return { providerAccountId: accountId, status: this.mapAccountStatus(configured.activation_status ?? account.status) };
  }

  async fetchLinkedAccount(providerAccountId: string): Promise<ProviderLinkedAccountResult> {
    const account = await this.request<Json>('GET', `/v2/accounts/${encodeURIComponent(providerAccountId)}`);
    return { providerAccountId, status: this.mapAccountStatus(account.status) };
  }

  verifyWebhook(input: { rawBody: Buffer; headers: Readonly<Record<string, string | string[] | undefined>>; now: Date }): WebhookVerification {
    const signature = headerValue(input.headers, 'x-razorpay-signature');
    const eventId = headerValue(input.headers, 'x-razorpay-event-id');
    if (!signature) return { valid: false, eventId, eventType: null, reason: 'MISSING_SIGNATURE' };
    if (!eventId) return { valid: false, eventId: null, eventType: null, reason: 'MISSING_EVENT_ID' };
    const expected = hmacSha256Hex(this.options.webhookSecret, input.rawBody);
    if (!safeEqual(expected, signature)) return { valid: false, eventId, eventType: null, reason: 'BAD_SIGNATURE' };
    try {
      const parsed = JSON.parse(input.rawBody.toString('utf8')) as { event?: unknown };
      return { valid: true, eventId, eventType: typeof parsed.event === 'string' ? parsed.event : null };
    } catch {
      return { valid: false, eventId, eventType: null, reason: 'MALFORMED' };
    }
  }

  parseWebhook(rawBody: Buffer): ParsedPaymentEvent {
    const body = JSON.parse(rawBody.toString('utf8')) as { event: string; created_at?: number; payload?: Record<string, { entity?: Json }> };
    const event = emptyParsedEvent(body.event, unixDate(body.created_at) ?? new Date());
    const payload = body.payload ?? {};
    const payment = payload.payment?.entity ? this.mapPayment(payload.payment.entity) : undefined;
    const refund = payload.refund?.entity ? this.mapRefund(payload.refund.entity) : undefined;
    const transfer = payload.transfer?.entity ? this.mapTransfer(payload.transfer.entity) : undefined;
    const dispute = payload.dispute?.entity;
    const account = payload.account?.entity;
    event.hint = {
      ...(payment ? { payment } : {}),
      ...(refund ? { refund } : {}),
      ...(transfer ? { transfers: [transfer] } : {}),
    };
    event.providerPaymentId = payment?.providerPaymentId ?? refund?.providerPaymentId ?? (transfer?.providerPaymentId || null) ?? str(dispute?.payment_id);
    event.providerOrderId = payment?.providerOrderId ?? null;
    event.amountMinor = refund?.amountMinor ?? (dispute ? big(dispute.amount) : null) ?? transfer?.amountMinor ?? payment?.amountMinor ?? null;
    event.failureCode = refund?.failureReason ?? payment?.failureCode ?? null;
    if (refund) {
      event.providerRefundId = refund.providerRefundId;
      event.refundRef = refund.refundRef;
      event.arn = refund.arn;
    }
    if (transfer) event.providerTransferId = transfer.providerTransferId;
    if (dispute) {
      event.providerDisputeId = str(dispute.id);
      event.disputeReasonCode = str(dispute.reason_code);
      event.disputeRespondBy = unixDate(dispute.respond_by);
    }
    switch (body.event) {
      case 'payment.authorized':
      case 'payment.captured':
      case 'payment.failed':
      case 'refund.processed':
      case 'refund.failed':
      case 'transfer.processed':
      case 'transfer.failed':
      case 'settlement.processed':
        event.type = body.event;
        break;
      case 'payment.dispute.created':
        event.type = 'dispute.created';
        break;
      case 'payment.dispute.won':
        event.type = 'dispute.won';
        break;
      case 'payment.dispute.lost':
        event.type = 'dispute.lost';
        break;
      case 'account.activated':
      case 'account.under_review':
      case 'account.needs_clarification':
      case 'account.suspended':
      case 'account.rejected':
        event.type = 'account.status_changed';
        event.providerAccountId = str(account?.id);
        event.accountStatus = this.mapAccountStatus(body.event.slice('account.'.length));
        break;
      default:
        event.type = 'ignored';
    }
    return event;
  }
}

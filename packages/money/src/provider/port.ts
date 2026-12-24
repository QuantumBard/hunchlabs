/**
 * PaymentProviderPort (Plan 02 §6.2a, §6.3, §12.4): everything the money engine needs from a
 * payment aggregator. Razorpay Route is primary; the mock implements identical semantics for
 * tests and local dev; PayU split settlements and trustee escrow plug in behind
 * {@link PayuSplitSettlementPort} / {@link TrusteeEscrowPort} (interfaces only for now).
 *
 * Amounts are integer paise (bigint). Provider identifiers are opaque strings.
 */
export type Tranche = 'A' | 'B' | 'C';
export const TRANCHE_KIND = { A: 'ADVANCE', B: 'MAIN', C: 'HOLDBACK' } as const;
export type TransferKindName = (typeof TRANCHE_KIND)[Tranche];

export interface TransferPlanLine {
  tranche: Tranche;
  amountMinor: bigint;
  /** Provider linked-account id (e.g. Razorpay `acc_…`). */
  linkedAccountRef: string;
}

export interface CreateOrderInput {
  amountMinor: bigint;
  currency: string;
  /** Our pre-order number (≤ 40 chars). */
  receipt: string;
  idempotencyKey: string;
  notes: Record<string, string>;
  /** Order-level on-hold transfers (A/B/C) to the seller's linked account (§6.3). */
  transfers: readonly TransferPlanLine[];
}

export interface ProviderOrder {
  providerOrderId: string;
  amountMinor: bigint;
  currency: string;
  status: 'created' | 'attempted' | 'paid';
}

export type ProviderPaymentStatus = 'created' | 'authorized' | 'captured' | 'refunded' | 'failed';

export interface ProviderPayment {
  providerPaymentId: string;
  providerOrderId: string | null;
  amountMinor: bigint;
  amountRefundedMinor: bigint;
  currency: string;
  status: ProviderPaymentStatus;
  method: string | null;
  /** Raw instrument reference (VPA / card id / token); hash it before storing. */
  instrumentRef: string | null;
  capturedAt: Date | null;
  failureCode: string | null;
  feeMinor: bigint | null;
  taxMinor: bigint | null;
}

export type ProviderTransferStatus = 'created' | 'pending' | 'processed' | 'settled' | 'failed' | 'reversed' | 'partially_reversed';

export interface ProviderTransfer {
  providerTransferId: string;
  providerPaymentId: string;
  linkedAccountRef: string;
  amountMinor: bigint;
  amountReversedMinor: bigint;
  onHold: boolean;
  status: ProviderTransferStatus;
  tranche: Tranche | null;
  settlementId: string | null;
}

export type ProviderRefundStatus = 'pending' | 'processed' | 'failed';

export interface ProviderRefund {
  providerRefundId: string;
  providerPaymentId: string;
  amountMinor: bigint;
  status: ProviderRefundStatus;
  arn: string | null;
  /** Our refund id, echoed back in notes (used to match webhooks). */
  refundRef: string | null;
  failureReason: string | null;
}

export interface CreateRefundInput {
  providerPaymentId: string;
  amountMinor: bigint;
  /** Reverse every on-hold transfer of the payment and refund from the reversed amount (Route `reverse_all`). */
  reverseAll: boolean;
  speed: 'normal' | 'optimum';
  /** Our refund id. */
  refundRef: string;
  idempotencyKey: string;
}

export type ProviderLinkedAccountStatus = 'CREATED' | 'UNDER_REVIEW' | 'NEEDS_CLARIFICATION' | 'ACTIVATED' | 'SUSPENDED';

export interface CreateLinkedAccountInput {
  /** Our organisation id (`reference_id`). */
  referenceId: string;
  legalName: string;
  businessType: string;
  email: string;
  phone: string;
  contactName: string;
  bank: { holderName: string; ifsc: string; accountNumber: string | null };
  pan: string | null;
  gstin: string | null;
}

export interface ProviderLinkedAccountResult {
  providerAccountId: string;
  status: ProviderLinkedAccountStatus;
}

export interface WebhookVerification {
  valid: boolean;
  eventId: string | null;
  eventType: string | null;
  reason?: string;
}

/** Normalised webhook event (superset of the contracts' `NormalisedPaymentEvent`). */
export type ParsedEventType =
  | 'payment.authorized'
  | 'payment.captured'
  | 'payment.failed'
  | 'refund.processed'
  | 'refund.failed'
  | 'transfer.processed'
  | 'transfer.settled'
  | 'transfer.failed'
  | 'settlement.processed'
  | 'dispute.created'
  | 'dispute.won'
  | 'dispute.lost'
  | 'account.status_changed'
  | 'ignored';

export interface ParsedPaymentEvent {
  type: ParsedEventType;
  rawType: string;
  occurredAt: Date;
  providerPaymentId: string | null;
  providerOrderId: string | null;
  providerRefundId: string | null;
  providerTransferId: string | null;
  providerDisputeId: string | null;
  providerAccountId: string | null;
  amountMinor: bigint | null;
  refundRef: string | null;
  failureCode: string | null;
  arn: string | null;
  disputeReasonCode: string | null;
  disputeRespondBy: Date | null;
  accountStatus: ProviderLinkedAccountStatus | null;
  /** Entities carried by the event; adapters may use them as a hint, the engine never trusts them alone. */
  hint: { payment?: ProviderPayment; transfers?: ProviderTransfer[]; refund?: ProviderRefund };
}

export interface PaymentProviderPort {
  readonly name: string;
  /** Publishable key id for the browser checkout (never a secret). */
  readonly publishableKeyId: string | null;
  createOrder(input: CreateOrderInput): Promise<ProviderOrder>;
  /** Checkout handler signature (Razorpay: HMAC(keySecret, `order_id|payment_id`)). */
  verifyPaymentSignature(input: { providerOrderId: string; providerPaymentId: string; signature: string }): boolean;
  fetchPayment(providerPaymentId: string, hint?: ParsedPaymentEvent): Promise<ProviderPayment>;
  listOrderPayments(providerOrderId: string): Promise<ProviderPayment[]>;
  capturePayment(providerPaymentId: string, amountMinor: bigint, currency: string): Promise<ProviderPayment>;
  listPaymentTransfers(providerPaymentId: string, hint?: ParsedPaymentEvent): Promise<ProviderTransfer[]>;
  fetchTransfer(providerTransferId: string): Promise<ProviderTransfer>;
  /** Releases the settlement hold (`PATCH /transfers/:id {on_hold: 0}`). */
  releaseTransfer(providerTransferId: string): Promise<ProviderTransfer>;
  reverseTransfer(input: { providerTransferId: string; amountMinor: bigint; idempotencyKey: string }): Promise<ProviderTransfer>;
  createRefund(input: CreateRefundInput): Promise<ProviderRefund>;
  listRefunds(providerPaymentId: string): Promise<ProviderRefund[]>;
  fetchRefund(providerRefundId: string): Promise<ProviderRefund>;
  createLinkedAccount(input: CreateLinkedAccountInput): Promise<ProviderLinkedAccountResult>;
  fetchLinkedAccount(providerAccountId: string): Promise<ProviderLinkedAccountResult>;
  verifyWebhook(input: { rawBody: Buffer; headers: Readonly<Record<string, string | string[] | undefined>>; now: Date }): WebhookVerification;
  parseWebhook(rawBody: Buffer): ParsedPaymentEvent;
}

export class ProviderError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly retryable: boolean,
    public readonly httpStatus: number | null = null,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

export function headerValue(headers: Readonly<Record<string, string | string[] | undefined>>, name: string): string | null {
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== wanted || value === undefined) continue;
    return Array.isArray(value) ? (value[0] ?? null) : value;
  }
  return null;
}

export function emptyParsedEvent(rawType: string, occurredAt: Date): ParsedPaymentEvent {
  return {
    type: 'ignored',
    rawType,
    occurredAt,
    providerPaymentId: null,
    providerOrderId: null,
    providerRefundId: null,
    providerTransferId: null,
    providerDisputeId: null,
    providerAccountId: null,
    amountMinor: null,
    refundRef: null,
    failureCode: null,
    arn: null,
    disputeReasonCode: null,
    disputeRespondBy: null,
    accountStatus: null,
    hint: {},
  };
}

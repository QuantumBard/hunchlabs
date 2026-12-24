import { z } from 'zod';
import {
  chargebackStatusSchema,
  ledgerAccountSchema,
  ledgerJournalTypeSchema,
  paymentPurposeSchema,
  paymentStatusSchema,
  transferKindSchema,
  transferStatusSchema,
} from '../common/commerce-enums.js';
import { currencyCodeSchema, moneyMinorSchema, nonNegativeMoneyMinorSchema } from '../common/money.js';
import { isoDateTimeSchema, uuidSchema } from '../common/primitives.js';

/**
 * Payments (Plan 02 §6, rewrite of the research-era module). HunchLabs never
 * holds buyer money: the payment aggregator captures, holds via on-hold
 * transfers, and releases on instruction (§6.3).
 */

export const paymentProviderSchema = z.enum(['razorpay', 'payu', 'cashfree', 'fake']);
export type PaymentProvider = z.infer<typeof paymentProviderSchema>;

/**
 * What the client needs to open the provider's checkout (returned by
 * `POST /checkout/preorders`). Contains a public key id, never a secret.
 */
export const providerCheckoutSchema = z.object({
  provider: paymentProviderSchema,
  /** Provider-side order id (e.g. Razorpay `order_…`). */
  providerOrderId: z.string().min(1),
  /** Publishable key id for the checkout widget. */
  keyId: z.string().min(1),
  amountMinor: nonNegativeMoneyMinorSchema,
  currency: currencyCodeSchema,
  /** Shown in the widget, e.g. "HunchLabs · Batch #1". */
  description: z.string().max(255),
  /** Our pre-order number, echoed back in notes. */
  receipt: z.string().max(40),
  prefill: z.object({ contactE164: z.string().optional(), email: z.string().optional() }).strict(),
  /** When the reservation (and this checkout) expires. */
  expiresAt: isoDateTimeSchema,
});
export type ProviderCheckoutDto = z.infer<typeof providerCheckoutSchema>;

/**
 * `POST /checkout/preorders/:id/payment-callback`: client-side handoff after the
 * widget completes. Advisory only; the webhook is the source of truth.
 */
export const paymentCallbackSchema = z
  .object({
    provider: paymentProviderSchema,
    providerOrderId: z.string().min(1).max(64),
    providerPaymentId: z.string().min(1).max(64),
    signature: z.string().min(1).max(256),
  })
  .strict();
export type PaymentCallbackInput = z.infer<typeof paymentCallbackSchema>;

export const paymentSchema = z.object({
  id: uuidSchema,
  purpose: paymentPurposeSchema,
  preorderId: uuidSchema.nullable(),
  provider: paymentProviderSchema,
  providerPaymentId: z.string().nullable(),
  amountMinor: nonNegativeMoneyMinorSchema,
  currency: currencyCodeSchema,
  status: paymentStatusSchema,
  method: z.string().nullable(),
  capturedAt: isoDateTimeSchema.nullable(),
  failureCode: z.string().nullable(),
  createdAt: isoDateTimeSchema,
});
export type PaymentDto = z.infer<typeof paymentSchema>;

/** Result returned to the client after the callback; `status` reflects our latest known state. */
export const paymentStatusResponseSchema = z.object({
  preorderId: uuidSchema,
  paymentStatus: paymentStatusSchema,
  /** True once the webhook has been processed and the pre-order is CONFIRMED. */
  confirmed: z.boolean(),
});
export type PaymentStatusResponse = z.infer<typeof paymentStatusResponseSchema>;

export const providerTransferSchema = z.object({
  id: uuidSchema,
  paymentId: uuidSchema,
  batchId: uuidSchema,
  kind: transferKindSchema,
  amountMinor: nonNegativeMoneyMinorSchema,
  reversedMinor: nonNegativeMoneyMinorSchema,
  status: transferStatusSchema,
  onHold: z.boolean(),
  createdAt: isoDateTimeSchema,
});
export type ProviderTransferDto = z.infer<typeof providerTransferSchema>;

/** Normalised webhook envelope stored as `PaymentEvent` before async processing (§11.7). */
export const paymentWebhookEventTypeSchema = z.enum([
  'payment.authorized',
  'payment.captured',
  'payment.failed',
  'refund.processed',
  'refund.failed',
  'transfer.processed',
  'transfer.settled',
  'transfer.failed',
  'settlement.processed',
  'dispute.created',
  'dispute.won',
  'dispute.lost',
  'account.status_changed',
]);
export type PaymentWebhookEventType = z.infer<typeof paymentWebhookEventTypeSchema>;

export const normalisedPaymentEventSchema = z.object({
  provider: paymentProviderSchema,
  providerEventId: z.string().min(1),
  type: paymentWebhookEventTypeSchema,
  occurredAt: isoDateTimeSchema,
  providerPaymentId: z.string().nullable(),
  providerRefundId: z.string().nullable(),
  providerTransferId: z.string().nullable(),
  amountMinor: nonNegativeMoneyMinorSchema.nullable(),
});
export type NormalisedPaymentEvent = z.infer<typeof normalisedPaymentEventSchema>;

export const chargebackSchema = z.object({
  id: uuidSchema,
  paymentId: uuidSchema,
  providerDisputeId: z.string(),
  reasonCode: z.string(),
  amountMinor: nonNegativeMoneyMinorSchema,
  status: chargebackStatusSchema,
  respondBy: isoDateTimeSchema,
  evidenceAssetIds: z.array(uuidSchema),
  createdAt: isoDateTimeSchema,
});
export type ChargebackDto = z.infer<typeof chargebackSchema>;

// ---------- Ledger (read models for statements and admin, Plan 02 §6, I-1/I-2) ----------

export const ledgerEntrySchema = z.object({
  account: ledgerAccountSchema,
  /** Signed: +debit / −credit; Σ per journal = 0. */
  amountMinor: moneyMinorSchema,
  organisationId: uuidSchema.nullable(),
  batchId: uuidSchema.nullable(),
});
export type LedgerEntryDto = z.infer<typeof ledgerEntrySchema>;

export const ledgerJournalSchema = z.object({
  id: uuidSchema,
  type: ledgerJournalTypeSchema,
  occurredAt: isoDateTimeSchema,
  memo: z.string().nullable(),
  entries: z.array(ledgerEntrySchema).min(2),
});
export type LedgerJournalDto = z.infer<typeof ledgerJournalSchema>;

/** `POST /admin/chargebacks/:chargebackId/evidence`: uploaded, scanned evidence files for the provider dispute. */
export const chargebackEvidenceSchema = z.object({ evidenceAssetIds: z.array(uuidSchema).min(1).max(10) }).strict();
export type ChargebackEvidenceInput = z.infer<typeof chargebackEvidenceSchema>;

/** `POST /admin/chargebacks/:chargebackId/accept`: concede the dispute; the note is audited. */
export const acceptChargebackSchema = z.object({ note: z.string().trim().min(5).max(500) }).strict();
export type AcceptChargebackInput = z.infer<typeof acceptChargebackSchema>;

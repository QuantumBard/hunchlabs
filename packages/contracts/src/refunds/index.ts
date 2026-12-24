import { z } from 'zod';
import { refundReasonSchema, refundStatusSchema } from '../common/commerce-enums.js';
import { ifscSchema, upiVpaSchema, bankAccountNumberSchema } from '../common/india.js';
import { nonNegativeMoneyMinorSchema, positiveMoneyMinorSchema } from '../common/money.js';
import { isoDateTimeSchema, uuidSchema } from '../common/primitives.js';

/**
 * Refunds (Plan 02 §6.7). Refunds go back to the original instrument via the
 * PA; `MANUAL_REQUIRED` is used when the instrument is gone or the payment is
 * too old for a normal refund, and Finance completes it by UPI/NEFT.
 */
export const refundSchema = z.object({
  id: uuidSchema,
  preorderId: uuidSchema,
  paymentId: uuidSchema,
  amountMinor: nonNegativeMoneyMinorSchema,
  reason: refundReasonSchema,
  status: refundStatusSchema,
  providerRefundId: z.string().nullable(),
  /** Bank ARN/RRN once processed. */
  arn: z.string().nullable(),
  failureCode: z.string().nullable(),
  attempts: z.number().int().nonnegative(),
  initiatedAt: isoDateTimeSchema,
  processedAt: isoDateTimeSchema.nullable(),
});
export type RefundDto = z.infer<typeof refundSchema>;

/** `POST /admin/refunds/:id/retry` ⬆ 🔑 (FINANCE). */
export const retryRefundSchema = z.object({ note: z.string().trim().max(500).optional() }).strict();
export type RetryRefundInput = z.infer<typeof retryRefundSchema>;

/** Where Finance sent a manual refund. Account numbers are input-only and stored encrypted. */
export const manualRefundDestinationSchema = z.discriminatedUnion('method', [
  z.object({ method: z.literal('UPI'), vpa: upiVpaSchema }).strict(),
  z
    .object({
      method: z.literal('NEFT'),
      accountHolderName: z.string().trim().min(2).max(200),
      accountNumber: bankAccountNumberSchema,
      ifsc: ifscSchema,
    })
    .strict(),
]);
export type ManualRefundDestination = z.infer<typeof manualRefundDestinationSchema>;

/** `POST /admin/refunds/:id/manual-complete` ⬆ 🔑 (FINANCE): records an out-of-band refund. */
export const manualCompleteRefundSchema = z
  .object({
    destination: manualRefundDestinationSchema,
    amountMinor: positiveMoneyMinorSchema,
    /** UTR / RRN of the bank transfer. */
    bankReference: z.string().trim().min(6).max(40),
    paidAt: isoDateTimeSchema,
    proofAssetId: uuidSchema.optional(),
    /** Why the refund was completed by hand (audited). */
    reason: z.string().trim().min(1).max(500),
  })
  .strict();
export type ManualCompleteRefundInput = z.infer<typeof manualCompleteRefundSchema>;

/** `POST /admin/refunds/:refundId/manual-approve` ⬆ 🔑: the checker step; a different staff member from the one who recorded the manual refund. */
export const manualApproveRefundSchema = z.object({ note: z.string().trim().max(500).optional() }).strict();
export type ManualApproveRefundInput = z.infer<typeof manualApproveRefundSchema>;

/**
 * `GET /admin/refunds/:refundId`: the refund plus the recorded manual payment, if any. Recording
 * (manual-complete) and approving (manual-approve) must be done by different Finance members.
 */
export const adminRefundDetailSchema = refundSchema.extend({
  manualPayment: z
    .object({
      /** UTR / RRN of the bank transfer. */
      bankReference: z.string(),
      /** From the `refund.manual_recorded` audit entry, written in the same transaction. */
      recordedById: uuidSchema.nullable(),
      recordedAt: isoDateTimeSchema.nullable(),
    })
    .nullable(),
});
export type AdminRefundDetailDto = z.infer<typeof adminRefundDetailSchema>;

import { z } from 'zod';
import {
  invoiceKindSchema,
  payoutStatusSchema,
  payoutTypeSchema,
  taxWithholdingKindSchema,
} from '../common/commerce-enums.js';
import { gstinSchema, indianStateCodeSchema } from '../common/india.js';
import { bpsSchema, moneyMinorSchema, nonNegativeMoneyMinorSchema, positiveMoneyMinorSchema } from '../common/money.js';
import { cursorPaginationQuerySchema } from '../common/pagination.js';
import { isoDateTimeSchema, uuidSchema } from '../common/primitives.js';

/**
 * Seller payouts, statements and tax documents (Plan 02 §6.4–6.6, §11.4).
 * A payout is a release decision executed as an on-hold transfer release at the
 * PA; approvals are maker-checker (approver ≠ requester).
 */
export const payoutSchema = z.object({
  id: uuidSchema,
  organisationId: uuidSchema,
  batchId: uuidSchema,
  type: payoutTypeSchema,
  grossMinor: nonNegativeMoneyMinorSchema,
  commissionMinor: nonNegativeMoneyMinorSchema,
  gstOnCommissionMinor: nonNegativeMoneyMinorSchema,
  tcsMinor: nonNegativeMoneyMinorSchema,
  tdsMinor: nonNegativeMoneyMinorSchema,
  /** Signed (reserve contributions, clawbacks, fee credits). */
  adjustmentsMinor: moneyMinorSchema,
  netMinor: moneyMinorSchema,
  status: payoutStatusSchema,
  scheduledFor: isoDateTimeSchema.nullable(),
  requestedById: uuidSchema.nullable(),
  approvedById: uuidSchema.nullable(),
  approvedAt: isoDateTimeSchema.nullable(),
  releasedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type PayoutDto = z.infer<typeof payoutSchema>;

export const payoutListQuerySchema = cursorPaginationQuerySchema.extend({
  batchId: uuidSchema.optional(),
  status: payoutStatusSchema.optional(),
});
export type PayoutListQuery = z.infer<typeof payoutListQuerySchema>;

/** `POST /admin/payouts/:id/approve` ⬆ 🔑 (FINANCE; approver ≠ requester → `MAKER_CHECKER_VIOLATION`). */
export const approvePayoutSchema = z
  .object({ confirmNetMinor: moneyMinorSchema, note: z.string().trim().max(500).optional() })
  .strict();
export type ApprovePayoutInput = z.infer<typeof approvePayoutSchema>;

// ---------- Tranche A advance requests — Plan 02 §6.4 ----------

/** `POST /batches/:batchId/advance-requests` 🔑 ⬆ (OWNER). Batch FUNDED with `advanceBps > 0`. */
export const createAdvanceRequestSchema = z
  .object({
    supplierName: z.string().trim().min(2).max(200),
    supplierGstin: gstinSchema,
    /**
     * PO / proforma amount. Tranche A releases whole pre-order shares (advanceBps of each payment)
     * up to min(requested, held shares, this); see `advanceAvailabilitySchema`.
     */
    poAmountMinor: positiveMoneyMinorSchema,
    requestedAmountMinor: positiveMoneyMinorSchema,
    poAssetIds: z.array(uuidSchema).min(1).max(5),
    expectedSupplyDate: isoDateTimeSchema,
  })
  .strict()
  .refine((v) => v.requestedAmountMinor <= v.poAmountMinor, {
    message: 'Requested amount cannot exceed the PO amount',
    path: ['requestedAmountMinor'],
  });
export type CreateAdvanceRequestInput = z.infer<typeof createAdvanceRequestSchema>;

/** `POST /advance-requests/:id/spend-proof`: supplier receipt within 5 business days of release. */
export const submitSpendProofSchema = z
  .object({
    receiptAssetIds: z.array(uuidSchema).min(1).max(5),
    paidAmountMinor: positiveMoneyMinorSchema,
    paidAt: isoDateTimeSchema,
    bankReference: z.string().trim().min(6).max(40).optional(),
  })
  .strict();
export type SubmitSpendProofInput = z.infer<typeof submitSpendProofSchema>;

export const advanceRequestStatusSchema = z.enum([
  'SUBMITTED',
  'VERIFYING',
  'APPROVED',
  'REJECTED',
  'RELEASED',
  'SPEND_PROOF_DUE',
  'SPEND_PROOF_ACCEPTED',
  'SPEND_PROOF_OVERDUE',
]);
export type AdvanceRequestStatus = z.infer<typeof advanceRequestStatusSchema>;

export const advanceRequestSchema = z.object({
  id: uuidSchema,
  batchId: uuidSchema,
  supplierName: z.string(),
  supplierGstin: z.string(),
  poAmountMinor: nonNegativeMoneyMinorSchema,
  requestedAmountMinor: nonNegativeMoneyMinorSchema,
  approvedAmountMinor: nonNegativeMoneyMinorSchema.nullable(),
  /**
   * What this request releases: whole pre-order shares, so it can be below the requested amount.
   * Refreshed at approval, when it becomes `approvedAmountMinor`. Optional so a client keeps parsing
   * responses from an API build that predates it.
   */
  releaseAmountMinor: nonNegativeMoneyMinorSchema.optional(),
  status: advanceRequestStatusSchema,
  payoutId: uuidSchema.nullable(),
  spendProofDueAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type AdvanceRequestDto = z.infer<typeof advanceRequestSchema>;

/**
 * `GET /batches/:batchId/advance-availability` (finance:read): what a production advance can
 * release now. Route releases whole transfers, so a request releases whole shares; the seller form
 * previews a request with `planAdvanceRelease` (`@hunchlabs/domain`), the same rule the server uses.
 */
export const advanceAvailabilitySchema = z.object({
  advanceBps: bpsSchema,
  /** Held ADVANCE shares of counted pre-orders (advanceBps of each payment, delivery included), oldest first. */
  shareAmountsMinor: z.array(positiveMoneyMinorSchema),
  /** Sum of the shares: the most a request can release, before the PO cap. */
  availableMinor: nonNegativeMoneyMinorSchema,
});
export type AdvanceAvailabilityDto = z.infer<typeof advanceAvailabilitySchema>;

// ---------- Statements and tax documents ----------

/** `GET /batches/:batchId/statement` (`finance:read`). */
export const batchStatementSchema = z.object({
  batchId: uuidSchema,
  grossCapturedMinor: nonNegativeMoneyMinorSchema,
  refundedMinor: nonNegativeMoneyMinorSchema,
  netGoodsMinor: moneyMinorSchema,
  commissionBps: bpsSchema,
  commissionMinor: nonNegativeMoneyMinorSchema,
  gstOnCommissionMinor: nonNegativeMoneyMinorSchema,
  tcsMinor: nonNegativeMoneyMinorSchema,
  tdsMinor: nonNegativeMoneyMinorSchema,
  feeCreditAppliedMinor: nonNegativeMoneyMinorSchema,
  releasedMinor: nonNegativeMoneyMinorSchema,
  onHoldMinor: nonNegativeMoneyMinorSchema,
  payouts: z.array(payoutSchema),
  generatedAt: isoDateTimeSchema,
});
export type BatchStatementDto = z.infer<typeof batchStatementSchema>;

export const platformInvoiceSchema = z.object({
  id: uuidSchema,
  number: z.string(),
  batchId: uuidSchema.nullable(),
  taxableMinor: nonNegativeMoneyMinorSchema,
  gstMinor: nonNegativeMoneyMinorSchema,
  totalMinor: nonNegativeMoneyMinorSchema,
  issuedAt: isoDateTimeSchema,
  pdfAvailable: z.boolean(),
});
export type PlatformInvoiceDto = z.infer<typeof platformInvoiceSchema>;

export const sellerInvoiceSchema = z.object({
  id: uuidSchema,
  kind: invoiceKindSchema,
  series: z.string(),
  number: z.string(),
  preorderId: uuidSchema.nullable(),
  taxableMinor: nonNegativeMoneyMinorSchema,
  cgstMinor: nonNegativeMoneyMinorSchema,
  sgstMinor: nonNegativeMoneyMinorSchema,
  igstMinor: nonNegativeMoneyMinorSchema,
  totalMinor: nonNegativeMoneyMinorSchema,
  placeOfSupplyState: indianStateCodeSchema,
  issuedAt: isoDateTimeSchema,
});
export type SellerInvoiceDto = z.infer<typeof sellerInvoiceSchema>;

export const taxPeriodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'YYYY-MM');

export const taxWithholdingSchema = z.object({
  id: uuidSchema,
  period: taxPeriodSchema,
  kind: taxWithholdingKindSchema,
  baseMinor: nonNegativeMoneyMinorSchema,
  rateBps: bpsSchema,
  amountMinor: nonNegativeMoneyMinorSchema,
  filedRef: z.string().nullable(),
});
export type TaxWithholdingDto = z.infer<typeof taxWithholdingSchema>;

/** `POST /admin/payouts/:payoutId/verify-po` ⬆ 🔑: the supplier PO is checked by a staff member other than the requester (the approver must be a third person). */
export const verifyPayoutPoSchema = z.object({ note: z.string().trim().max(500).optional() }).strict();
export type VerifyPayoutPoInput = z.infer<typeof verifyPayoutPoSchema>;

/** `POST /admin/payouts/:payoutId/reject` ⬆: cancels a SCHEDULED or AWAITING_APPROVAL payout; the reason is audited. */
export const rejectPayoutSchema = z.object({ reason: z.string().trim().min(5).max(500) }).strict();
export type RejectPayoutInput = z.infer<typeof rejectPayoutSchema>;

/**
 * `GET /admin/payouts/:payoutId`: the payout plus the Tranche A supplier PO and who verified it,
 * so the console can enforce requester ≠ PO verifier ≠ approver before the API does.
 */
export const adminPayoutDetailSchema = payoutSchema.extend({
  poVerifiedById: uuidSchema.nullable(),
  poVerifiedAt: isoDateTimeSchema.nullable(),
  supplierName: z.string().nullable(),
  supplierGstin: z.string().nullable(),
  supplierPoAmountMinor: nonNegativeMoneyMinorSchema.nullable(),
  poAssetIds: z.array(uuidSchema),
});
export type AdminPayoutDetailDto = z.infer<typeof adminPayoutDetailSchema>;

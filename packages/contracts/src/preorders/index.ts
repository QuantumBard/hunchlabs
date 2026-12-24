import { z } from 'zod';
import { maskedShippingAddressSchema, shippingAddressSnapshotSchema } from '../addresses/index.js';
import {
  amendmentOutcomeSchema,
  amendmentTypeSchema,
  batchStatusSchema,
  invoiceKindSchema,
  preorderRiskStatusSchema,
  preorderStatusSchema,
  refundStatusSchema,
  shipmentStatusSchema,
} from '../common/commerce-enums.js';
import { indianStateCodeSchema } from '../common/india.js';
import { bpsSchema, nonNegativeMoneyMinorSchema } from '../common/money.js';
import { cursorPaginationQuerySchema } from '../common/pagination.js';
import { isoDateTimeSchema, uuidSchema } from '../common/primitives.js';

/** Pre-order number, e.g. "HL-PO-26-000123". */
export const preorderNumberSchema = z.string().regex(/^HL-PO-\d{2}-\d{6,}$/, 'Pre-order number like HL-PO-26-000123');

export const preorderItemSchema = z.object({
  id: uuidSchema,
  tierId: uuidSchema,
  tierLabel: z.string(),
  variantId: uuidSchema,
  quantity: z.number().int().positive(),
  unitsPerItem: z.number().int().positive(),
  unitPriceMinor: nonNegativeMoneyMinorSchema,
  lineTotalMinor: nonNegativeMoneyMinorSchema,
  hsnCode: z.string(),
  gstRateBps: bpsSchema,
});
export type PreorderItemDto = z.infer<typeof preorderItemSchema>;

export const preorderTimelineEntrySchema = z.object({
  status: preorderStatusSchema,
  at: isoDateTimeSchema,
  /** Buyer-facing explanation, e.g. "Batch funded: production starts by 3 Mar". */
  message: z.string().nullable(),
});
export type PreorderTimelineEntry = z.infer<typeof preorderTimelineEntrySchema>;

const preorderCoreSchema = z.object({
  id: uuidSchema,
  number: preorderNumberSchema,
  batchId: uuidSchema,
  organisationId: uuidSchema,
  termsVersionId: uuidSchema,
  status: preorderStatusSchema,
  items: z.array(preorderItemSchema).min(1),
  itemsSubtotalMinor: nonNegativeMoneyMinorSchema,
  deliveryFeeMinor: nonNegativeMoneyMinorSchema,
  totalMinor: nonNegativeMoneyMinorSchema,
  units: z.number().int().positive(),
  paidMinor: nonNegativeMoneyMinorSchema,
  refundedMinor: nonNegativeMoneyMinorSchema,
  deliveryZoneCode: z.string(),
  buyerStateCode: indianStateCodeSchema,
  reservationExpiresAt: isoDateTimeSchema.nullable(),
  confirmedAt: isoDateTimeSchema.nullable(),
  cancelledAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
});

/** Buyer view (`GET /me/preorders/:id`). */
export const buyerPreorderSchema = preorderCoreSchema.extend({
  batch: z.object({
    publicCode: z.string(),
    number: z.number().int().positive(),
    status: batchStatusSchema,
    productTitle: z.string(),
    sellerDisplayName: z.string(),
    estDispatchBy: isoDateTimeSchema,
    cutoffAt: isoDateTimeSchema,
  }),
  termsLabel: z.string(),
  termsChecksumSha256: z.string(),
  shippingAddress: shippingAddressSnapshotSchema.nullable(),
  timeline: z.array(preorderTimelineEntrySchema),
  /** Buyer may cancel (CONFIRMED and batch LIVE/PAUSED/CLOSING before `closeAt`). */
  canCancel: z.boolean(),
  /** Pending amendment awaiting this buyer's choice, if any. */
  pendingAmendment: z
    .object({
      amendmentId: uuidSchema,
      type: amendmentTypeSchema,
      dueAt: isoDateTimeSchema,
      defaultOutcome: amendmentOutcomeSchema,
    })
    .nullable(),
  refunds: z.array(
    z.object({
      id: uuidSchema,
      amountMinor: nonNegativeMoneyMinorSchema,
      status: refundStatusSchema,
      /** Bank ARN/RRN once processed, so the buyer can trace it. */
      arn: z.string().nullable(),
      processedAt: isoDateTimeSchema.nullable(),
    }),
  ),
  shipment: z
    .object({
      carrier: z.string(),
      awb: z.string().nullable(),
      trackingUrl: z.string().url().nullable(),
      status: shipmentStatusSchema,
      deliveredAt: isoDateTimeSchema.nullable(),
    })
    .nullable(),
});
export type BuyerPreorderDto = z.infer<typeof buyerPreorderSchema>;

export const buyerPreorderListQuerySchema = cursorPaginationQuerySchema.extend({
  status: preorderStatusSchema.optional(),
});
export type BuyerPreorderListQuery = z.infer<typeof buyerPreorderListQuerySchema>;

export const buyerPreorderSummarySchema = preorderCoreSchema
  .pick({ id: true, number: true, batchId: true, status: true, totalMinor: true, createdAt: true })
  .extend({ productTitle: z.string(), sellerDisplayName: z.string(), primaryImageUrl: z.string().url().nullable() });
export type BuyerPreorderSummaryDto = z.infer<typeof buyerPreorderSummarySchema>;

/**
 * Seller view (`GET /batches/:batchId/preorders`). Address is masked until the
 * batch is LOCKED; full snapshot only after LOCKED and with `preorder:read_pii`.
 * The buyer's phone/email are never exposed here.
 */
export const sellerPreorderSchema = preorderCoreSchema.extend({
  riskStatus: preorderRiskStatusSchema,
  maskedAddress: maskedShippingAddressSchema,
  shippingAddress: shippingAddressSnapshotSchema.nullable(),
});
export type SellerPreorderDto = z.infer<typeof sellerPreorderSchema>;

export const sellerPreorderListQuerySchema = cursorPaginationQuerySchema.extend({
  status: preorderStatusSchema.optional(),
  zoneCode: z.string().max(24).optional(),
});
export type SellerPreorderListQuery = z.infer<typeof sellerPreorderListQuerySchema>;

// ---------- Buyer actions ----------

/** `POST /me/preorders/:id/cancel` 🔑. Full refund, no fee (§5.5). */
export const cancelPreorderSchema = z
  .object({
    reason: z.enum(['CHANGED_MIND', 'ORDERED_BY_MISTAKE', 'FOUND_ELSEWHERE', 'DELIVERY_TOO_LATE', 'OTHER']),
    note: z.string().trim().max(500).optional(),
  })
  .strict();
export type CancelPreorderInput = z.infer<typeof cancelPreorderSchema>;

/** `POST /me/preorders/:id/amendment-response`: CONTINUE or REFUND for a delay/extension (§5.6). */
export const amendmentResponseSchema = z
  .object({ amendmentId: uuidSchema, outcome: amendmentOutcomeSchema })
  .strict();
export type AmendmentResponseInput = z.infer<typeof amendmentResponseSchema>;

/** `POST /me/preorders/:id/confirm-delivery`. */
export const confirmDeliverySchema = z.object({ receivedInGoodCondition: z.boolean() }).strict();
export type ConfirmDeliveryInput = z.infer<typeof confirmDeliverySchema>;

/** `POST /me/preorders/:id/review` (Phase 2, Plan 03 G21). Separate publish consent; moderated. */
export const createReviewSchema = z
  .object({
    rating: z.number().int().min(1).max(5),
    title: z.string().trim().max(80).optional(),
    body: z.string().trim().min(10).max(2_000),
    publishConsent: z.boolean(),
  })
  .strict();
export type CreateReviewInput = z.infer<typeof createReviewSchema>;

export const preorderDocumentSchema = z.object({
  id: uuidSchema,
  kind: invoiceKindSchema,
  number: z.string(),
  issuedAt: isoDateTimeSchema,
  /** Short-lived signed URL. */
  downloadUrl: z.string().url().nullable(),
});
export type PreorderDocumentDto = z.infer<typeof preorderDocumentSchema>;

/** `GET /me/preorders/:id/documents`. */
export const preorderDocumentsSchema = z.object({ preorderId: uuidSchema, documents: z.array(preorderDocumentSchema) });
export type PreorderDocumentsDto = z.infer<typeof preorderDocumentsSchema>;

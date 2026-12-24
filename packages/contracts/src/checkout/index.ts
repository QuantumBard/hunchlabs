import { z } from 'zod';
import { attributionTouchSchema } from '../common/attribution.js';
import { nonNegativeMoneyMinorSchema } from '../common/money.js';
import { isoDateTimeSchema, uuidSchema } from '../common/primitives.js';
import { providerCheckoutSchema } from '../payments/index.js';
import { buyerPreorderSchema } from '../preorders/index.js';

/** Maximum distinct tier lines per pre-order (= max tiers per batch). */
export const MAX_CHECKOUT_LINES = 5;

export const checkoutItemSchema = z
  .object({
    tierId: uuidSchema,
    quantity: z.number().int().min(1).max(1_000),
  })
  .strict();
export type CheckoutItemInput = z.infer<typeof checkoutItemSchema>;

/**
 * `POST /checkout/preorders` 🔑 (buyer, phone verified; Plan 02 §11.5).
 * Reserves units for 15 minutes and returns `{preorder, providerCheckout}`.
 * `confirmTotalMinor` must equal the server-computed total (else 409
 * `TOTAL_MISMATCH`); `termsVersionId` must be current (else `TERMS_VERSION_MISMATCH`).
 */
export const createPreorderCheckoutSchema = z
  .object({
    batchId: uuidSchema,
    termsVersionId: uuidSchema,
    items: z
      .array(checkoutItemSchema)
      .min(1)
      .max(MAX_CHECKOUT_LINES)
      .refine((items) => new Set(items.map((i) => i.tierId)).size === items.length, 'Each tier may appear once'),
    addressId: uuidSchema,
    confirmTotalMinor: nonNegativeMoneyMinorSchema,
    attribution: attributionTouchSchema.optional(),
    /** Plan 03 G4 "recent pre-orders" ticker (initial + city only). */
    publicDisplayConsent: z.boolean().optional(),
  })
  .strict();
export type CreatePreorderCheckoutInput = z.infer<typeof createPreorderCheckoutSchema>;

/** Single-figure total with breakup (goods, delivery, tax) [S-C1]; shown before payment. */
export const checkoutTotalsSchema = z.object({
  itemsSubtotalMinor: nonNegativeMoneyMinorSchema,
  deliveryFeeMinor: nonNegativeMoneyMinorSchema,
  /** GST included in the above (informational; prices are GST-inclusive). */
  includedGstMinor: nonNegativeMoneyMinorSchema,
  totalMinor: nonNegativeMoneyMinorSchema,
  units: z.number().int().positive(),
  deliveryZoneCode: z.string(),
});
export type CheckoutTotals = z.infer<typeof checkoutTotalsSchema>;

/** `POST /checkout/quote`: price the cart without reserving (used to fill `confirmTotalMinor`). */
export const checkoutQuoteRequestSchema = createPreorderCheckoutSchema
  .pick({ batchId: true, termsVersionId: true, items: true, addressId: true })
  .strict();
export type CheckoutQuoteRequest = z.infer<typeof checkoutQuoteRequestSchema>;

export const checkoutQuoteSchema = checkoutTotalsSchema.extend({
  termsVersionId: uuidSchema,
  termsChecksumSha256: z.string(),
});
export type CheckoutQuoteDto = z.infer<typeof checkoutQuoteSchema>;

export const createPreorderCheckoutResponseSchema = z.object({
  preorder: buyerPreorderSchema,
  /** Null for RESERVE_THEN_PAY batches (payment is requested after the goal is met). */
  providerCheckout: providerCheckoutSchema.nullable(),
  reservationExpiresAt: isoDateTimeSchema.nullable(),
});
export type CreatePreorderCheckoutResponse = z.infer<typeof createPreorderCheckoutResponseSchema>;

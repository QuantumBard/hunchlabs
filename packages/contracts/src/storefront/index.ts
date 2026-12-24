import { z } from 'zod';
import { publicBatchCardSchema, publicBatchSchema, sellerDisclosureSchema } from '../batches/index.js';
import { productMediaSchema, productVariantSchema } from '../catalog/index.js';
import { batchStatusSchema, sellerTierSchema } from '../common/commerce-enums.js';
import { pincodeSchema } from '../common/india.js';
import { nonNegativeMoneyMinorSchema } from '../common/money.js';
import { cursorPaginationQuerySchema } from '../common/pagination.js';
import { emailSchema, indianMobileE164Schema, isoDateTimeSchema, slugSchema, uuidSchema } from '../common/primitives.js';

/** Public storefront (Plan 02 §11.5). No auth; never returns buyer PII. */

/** `GET /public/batches?category=&status=live&cursor=`. */
export const publicBatchListQuerySchema = cursorPaginationQuerySchema.extend({
  category: slugSchema.optional(),
  status: z.enum(['live', 'upcoming', 'funded', 'delivered']).default('live'),
});
export type PublicBatchListQuery = z.infer<typeof publicBatchListQuerySchema>;


/** `GET /public/brands/:orgSlug`: seller disclosures, active batch, past batches. */
export const publicBrandSchema = z.object({
  organisationSlug: z.string(),
  displayName: z.string(),
  logoUrl: z.string().url().nullable(),
  website: z.string().url().nullable(),
  disclosures: sellerDisclosureSchema,
  activeBatches: z.array(publicBatchCardSchema),
  pastBatches: z.array(publicBatchCardSchema),
  products: z.array(
    z.object({ id: uuidSchema, slug: z.string(), title: z.string(), primaryImageUrl: z.string().url().nullable() }),
  ),
});
export type PublicBrandDto = z.infer<typeof publicBrandSchema>;

/** `GET /public/brands/:orgSlug/products/:productSlug`. */
export const publicProductSchema = z.object({
  id: uuidSchema,
  slug: z.string(),
  title: z.string(),
  brandName: z.string(),
  shortDescription: z.string(),
  description: z.string(),
  story: z.string().nullable(),
  countryOfOrigin: z.string(),
  /** Category disclosures rendered per §4.4 (manufacturer, FSSAI, net quantity, etc.). */
  disclosures: z.record(z.unknown()),
  variants: z.array(productVariantSchema.omit({ status: true })),
  media: z.array(productMediaSchema.omit({ moderationStatus: true })),
  seller: sellerDisclosureSchema,
  activeBatch: publicBatchCardSchema.nullable(),
  pastBatches: z.array(publicBatchCardSchema),
});
export type PublicProductDto = z.infer<typeof publicProductSchema>;

/** `GET /public/b/:publicCode`: share-code resolution (Plan 03 share links). */
export const shareCodeResolutionSchema = z.object({
  publicCode: z.string(),
  batchId: uuidSchema,
  status: batchStatusSchema,
  /** Canonical web page path, e.g. `/brands/millet-co/ragi-chips` (apps/web brands/[orgSlug]/[productSlug]). */
  canonicalPath: z.string(),
  batch: publicBatchSchema,
});
export type ShareCodeResolutionDto = z.infer<typeof shareCodeResolutionSchema>;

/** `GET /public/batches/:batchId/serviceability?pincode=`. */
export const serviceabilityQuerySchema = z.object({ pincode: pincodeSchema });
export type ServiceabilityQuery = z.infer<typeof serviceabilityQuerySchema>;

export const serviceabilitySchema = z.object({
  pincode: pincodeSchema,
  serviceable: z.boolean(),
  zoneCode: z.string().nullable(),
  zoneLabel: z.string().nullable(),
  deliveryFeeMinor: nonNegativeMoneyMinorSchema.nullable(),
  estDeliveryFrom: isoDateTimeSchema.nullable(),
  estDeliveryBy: isoDateTimeSchema.nullable(),
  /** Why not serviceable (e.g. GST-unregistered seller: intra-state only). */
  reason: z.enum(['NO_ZONE_MATCH', 'UNKNOWN_PINCODE', 'NON_DELIVERY_PINCODE', 'INTRA_STATE_ONLY']).nullable(),
});
export type ServiceabilityDto = z.infer<typeof serviceabilitySchema>;

/**
 * `POST /public/batches/:batchId/interest` · `/public/products/:productId/interest`
 * (Plan 03 G5 "notify me"). Signed-in buyers send `{}` + consent; anonymous visitors
 * add one contact. Never counted as demand or shown as pre-orders.
 */
export const registerInterestSchema = z
  .object({
    channel: z.enum(['EMAIL', 'SMS', 'WHATSAPP']),
    email: emailSchema.optional(),
    phoneE164: indianMobileE164Schema.optional(),
    /** Explicit consent to be notified (DPDP; Agent 1 records the consent). */
    notifyConsent: z.literal(true),
    /** Cloudflare Turnstile token (anonymous visitors; ignored when Turnstile is not configured). */
    turnstileToken: z.string().max(2_048).optional(),
  })
  .strict()
  .refine((v) => !(v.email && v.phoneE164), 'Provide at most one contact')
  .refine((v) => v.channel !== 'EMAIL' || v.phoneE164 === undefined, {
    message: 'Email channel takes an email',
    path: ['phoneE164'],
  })
  .refine((v) => v.channel === 'EMAIL' || v.email === undefined, {
    message: 'SMS/WhatsApp channels take a phone number',
    path: ['email'],
  });
export type RegisterInterestInput = z.infer<typeof registerInterestSchema>;

/**
 * `DELETE /public/batches/:batchId/interest` · `/public/products/:productId/interest`.
 * Signed-in buyers send `{}`; anonymous visitors name the contact they registered. Always 204,
 * so the endpoint never reveals whether a contact is on a list.
 */
export const withdrawInterestSchema = z
  .object({
    email: emailSchema.optional(),
    phoneE164: indianMobileE164Schema.optional(),
    turnstileToken: z.string().max(2_048).optional(),
  })
  .strict()
  .refine((v) => !(v.email && v.phoneE164), 'Provide at most one contact');
export type WithdrawInterestInput = z.infer<typeof withdrawInterestSchema>;

export const interestRegistrationSchema = z.object({
  registered: z.boolean(),
  batchId: uuidSchema.nullable(),
  productId: uuidSchema,
});
export type InterestRegistrationDto = z.infer<typeof interestRegistrationSchema>;

/** `GET /public/brands/:orgSlug/track-record` (`seller_track_record` view, Plan 03 G4/G11). */
export const sellerTrackRecordSchema = z.object({
  organisationSlug: z.string(),
  tier: sellerTierSchema,
  verifiedSince: isoDateTimeSchema.nullable(),
  batchesFunded: z.number().int().nonnegative(),
  batchesFailed: z.number().int().nonnegative(),
  batchesDelivered: z.number().int().nonnegative(),
  batchesDeliveredOnTime: z.number().int().nonnegative(),
  preordersDelivered: z.number().int().nonnegative(),
  badges: z.array(z.enum(['VERIFIED_SELLER', 'FSSAI_VERIFIED', 'GST_VERIFIED', 'ON_TIME_DELIVERY', 'FOUNDING_MAKER'])),
});
export type SellerTrackRecordDto = z.infer<typeof sellerTrackRecordSchema>;

/** "Recent pre-orders" ticker entry (Plan 03 G4): initial + city only, with explicit buyer consent. */
export const recentPreorderTickerEntrySchema = z.object({
  initial: z.string().max(2),
  city: z.string(),
  at: isoDateTimeSchema,
});
export type RecentPreorderTickerEntry = z.infer<typeof recentPreorderTickerEntrySchema>;

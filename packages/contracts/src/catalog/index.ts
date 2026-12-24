import { z } from 'zod';
import {
  assetPurposeSchema,
  assetScanStatusSchema,
  assetVisibilitySchema,
  categoryStatusSchema,
  fulfilmentClassSchema,
  mediaModerationStatusSchema,
  mediaRoleSchema,
  productStatusSchema,
  productVariantStatusSchema,
} from '../common/commerce-enums.js';
import { countryCodeSchema, hsnCodeSchema } from '../common/india.js';
import { bpsSchema, nonNegativeMoneyMinorSchema, positiveMoneyMinorSchema } from '../common/money.js';
import { cursorPaginationQuerySchema } from '../common/pagination.js';
import { isoDateTimeSchema, slugSchema, uuidSchema } from '../common/primitives.js';
import { complianceSchemaIdSchema } from './compliance/index.js';

export * from './compliance/index.js';

// ============================================================================
// Categories — Plan 02 §4.1, §11.2
// ============================================================================

export const categorySchema = z.object({
  id: uuidSchema,
  slug: z.string(),
  name: z.string(),
  parentId: uuidSchema.nullable(),
  status: categoryStatusSchema,
  fulfilmentClass: fulfilmentClassSchema.nullable(),
  preorderEnabled: z.boolean(),
  /** Null for non-leaf or not-yet-enabled categories. */
  complianceSchemaId: complianceSchemaIdSchema.nullable(),
  requiredLicenceTypes: z.array(z.string()),
});
export type CategoryDto = z.infer<typeof categorySchema>;

/** `GET /categories/:slug/compliance-schema`: drives the dynamic product form (JSON Schema rendered from zod). */
export const categoryComplianceSchemaResponseSchema = z.object({
  categoryId: uuidSchema,
  complianceSchemaId: complianceSchemaIdSchema,
  version: z.number().int().positive(),
  jsonSchema: z.record(z.unknown()),
  returnPolicyCodes: z.array(z.string()),
  requiredMediaRoles: z.array(mediaRoleSchema),
});
export type CategoryComplianceSchemaResponse = z.infer<typeof categoryComplianceSchemaResponseSchema>;

// ============================================================================
// Products — Plan 02 §4.2
// ============================================================================

/** GST rates that apply to goods in scope (0 %, 5 %, 12 %, 18 %, 28 %), in bps. Seller-declared [CA]. */
export const GST_RATE_BPS = [0, 500, 1200, 1800, 2800] as const;
export const gstRateBpsSchema = bpsSchema.refine(
  (v) => (GST_RATE_BPS as readonly number[]).includes(v),
  'Unsupported GST rate',
);

export const productClaimSchema = z
  .object({
    text: z.string().trim().min(2).max(120),
    /** Asset id of a lab report or certificate (private bucket). */
    substantiationAssetId: uuidSchema.optional(),
  })
  .strict();
export type ProductClaim = z.infer<typeof productClaimSchema>;

const productFieldsSchema = z.object({
  title: z.string().trim().min(3).max(80),
  slug: slugSchema,
  brandName: z.string().trim().min(1).max(80),
  shortDescription: z.string().trim().min(10).max(160),
  /** Markdown subset (no HTML, no images); sanitised on render. */
  description: z.string().trim().min(20).max(10_000),
  /** Founder story (Plan 03 G4). */
  story: z.string().trim().max(5_000).optional(),
  hsnCode: hsnCodeSchema,
  gstRateBps: gstRateBpsSchema,
  countryOfOrigin: countryCodeSchema.default('IN'),
  manufacturerName: z.string().trim().min(2).max(200),
  manufacturerAddress: z.string().trim().min(5).max(500),
  packerName: z.string().trim().max(200).optional(),
  packerAddress: z.string().trim().max(500).optional(),
  /** Validated server-side against the category's compliance schema (§4.3). */
  complianceAttributes: z.record(z.unknown()),
  claims: z.array(productClaimSchema).max(10).default([]),
});

/** `POST /products` (`product:write`). Drafts may be incomplete; `submit` enforces completeness. */
export const createProductSchema = productFieldsSchema
  .extend({ categoryId: uuidSchema })
  .partial({ description: true, complianceAttributes: true, manufacturerName: true, manufacturerAddress: true })
  .strict();
export type CreateProductInput = z.infer<typeof createProductSchema>;

/** `PATCH /products/:productId`. Editing an APPROVED product bumps `currentRevision` and needs re-approval. */
export const updateProductSchema = productFieldsSchema
  .extend({ categoryId: uuidSchema })
  .partial()
  .strict();
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export const productSchema = z.object({
  id: uuidSchema,
  organisationId: uuidSchema,
  categoryId: uuidSchema,
  slug: z.string(),
  title: z.string(),
  brandName: z.string(),
  shortDescription: z.string(),
  description: z.string(),
  story: z.string().nullable(),
  hsnCode: z.string(),
  gstRateBps: bpsSchema,
  countryOfOrigin: z.string(),
  manufacturerName: z.string(),
  manufacturerAddress: z.string(),
  packerName: z.string().nullable(),
  packerAddress: z.string().nullable(),
  complianceSchemaId: complianceSchemaIdSchema.nullable(),
  complianceSchemaVersion: z.number().int().positive().nullable(),
  complianceAttributes: z.record(z.unknown()),
  claims: z.array(productClaimSchema),
  status: productStatusSchema,
  approvedRevision: z.number().int().nonnegative(),
  currentRevision: z.number().int().positive(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type ProductDto = z.infer<typeof productSchema>;

export const productListQuerySchema = cursorPaginationQuerySchema.extend({
  status: productStatusSchema.optional(),
  categoryId: uuidSchema.optional(),
});
export type ProductListQuery = z.infer<typeof productListQuerySchema>;

/** `POST /products/:productId/submit` (`product:submit`). Opens `ModerationCase(PRODUCT)`. */
export const submitProductSchema = z
  .object({ confirmAccuracy: z.literal(true), noteToReviewer: z.string().trim().max(1_000).optional() })
  .strict();
export type SubmitProductInput = z.infer<typeof submitProductSchema>;

// ============================================================================
// Variants (SKUs) — Plan 02 §4.2
// ============================================================================

/** Legal-metrology net quantity units (`N` = number/pieces). */
export const netQuantityUnitSchema = z.enum(['g', 'kg', 'ml', 'l', 'N', 'cm', 'm', 'pair', 'set']);
export type NetQuantityUnit = z.infer<typeof netQuantityUnitSchema>;

const variantFieldsSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9._\-/]+$/, 'Letters, digits and . _ - / only'),
  name: z.string().trim().min(1).max(80),
  /** e.g. `{ size: 'M', colour: 'Charcoal' }`. */
  attributes: z.record(z.string().min(1).max(32), z.string().max(64)).default({}),
  netQuantityValue: z.number().int().positive(),
  netQuantityUnit: netQuantityUnitSchema,
  /** Printed MRP, inclusive of all taxes. */
  mrpMinor: positiveMoneyMinorSchema,
  shippingWeightGrams: z.number().int().positive().max(50_000),
  lengthMm: z.number().int().positive().max(2_000),
  widthMm: z.number().int().positive().max(2_000),
  heightMm: z.number().int().positive().max(2_000),
});

export const createProductVariantSchema = variantFieldsSchema.strict();
export type CreateProductVariantInput = z.infer<typeof createProductVariantSchema>;

export const updateProductVariantSchema = variantFieldsSchema
  .partial()
  .extend({ status: productVariantStatusSchema.optional() })
  .strict();
export type UpdateProductVariantInput = z.infer<typeof updateProductVariantSchema>;

export const productVariantSchema = z.object({
  id: uuidSchema,
  productId: uuidSchema,
  sku: z.string(),
  name: z.string(),
  attributes: z.record(z.string()),
  netQuantityValue: z.number().int(),
  netQuantityUnit: netQuantityUnitSchema,
  mrpMinor: nonNegativeMoneyMinorSchema,
  /** LM 6(11) unit sale price label, e.g. "₹81.67 per 100 g"; computed. */
  unitSalePriceLabel: z.string().nullable(),
  shippingWeightGrams: z.number().int(),
  lengthMm: z.number().int(),
  widthMm: z.number().int(),
  heightMm: z.number().int(),
  status: productVariantStatusSchema,
});
export type ProductVariantDto = z.infer<typeof productVariantSchema>;

// ============================================================================
// Uploads and media — Plan 02 §4.6
// ============================================================================

export const UPLOAD_LIMITS_BYTES = {
  image: 10 * 1024 * 1024,
  video: 50 * 1024 * 1024,
  pdf: 15 * 1024 * 1024,
} as const;

export const UPLOAD_MIME_ALLOW_LIST = {
  image: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'],
  video: ['video/mp4', 'video/webm'],
  pdf: ['application/pdf'],
} as const;

export const uploadMimeTypeSchema = z.enum([
  ...UPLOAD_MIME_ALLOW_LIST.image,
  ...UPLOAD_MIME_ALLOW_LIST.video,
  ...UPLOAD_MIME_ALLOW_LIST.pdf,
]);
export type UploadMimeType = z.infer<typeof uploadMimeTypeSchema>;

/** Maximum size for a MIME type (images 10 MB, video 50 MB, PDF 15 MB). */
export function uploadLimitBytesFor(mimeType: UploadMimeType): number {
  if (mimeType.startsWith('image/')) return UPLOAD_LIMITS_BYTES.image;
  if (mimeType.startsWith('video/')) return UPLOAD_LIMITS_BYTES.video;
  return UPLOAD_LIMITS_BYTES.pdf;
}

/** Purposes a client may request (`POST /uploads`). Others (invoices, exports) are server-generated. */
export const clientUploadPurposeSchema = assetPurposeSchema.extract([
  'PRODUCT_MEDIA',
  'LABEL',
  'BATCH_UPDATE',
  'KYB_DOC',
  'POD',
  'GRIEVANCE_EVIDENCE',
]);
export type ClientUploadPurpose = z.infer<typeof clientUploadPurposeSchema>;

/** `POST /uploads` (`media:upload`) → signed PUT URL. */
export const createUploadIntentSchema = z
  .object({
    purpose: clientUploadPurposeSchema,
    mimeType: uploadMimeTypeSchema,
    sizeBytes: z.number().int().positive(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/, 'Lower-case hex SHA-256'),
    fileName: z.string().trim().min(1).max(200).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.sizeBytes > uploadLimitBytesFor(value.mimeType)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['sizeBytes'], message: 'File is too large for its type' });
    }
    const publicPurpose = value.purpose === 'PRODUCT_MEDIA' || value.purpose === 'BATCH_UPDATE';
    if (publicPurpose && value.mimeType === 'application/pdf') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['mimeType'], message: 'PDFs are not allowed for media' });
    }
  });
export type CreateUploadIntentInput = z.infer<typeof createUploadIntentSchema>;

export const uploadIntentSchema = z.object({
  assetId: uuidSchema,
  uploadUrl: z.string().url(),
  method: z.literal('PUT'),
  /** Headers the client must send with the PUT (content type, checksum). */
  headers: z.record(z.string()),
  expiresAt: isoDateTimeSchema,
  visibility: assetVisibilitySchema,
});
export type UploadIntentDto = z.infer<typeof uploadIntentSchema>;

export const assetSchema = z.object({
  id: uuidSchema,
  purpose: assetPurposeSchema,
  mimeType: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  visibility: assetVisibilitySchema,
  scanStatus: assetScanStatusSchema,
  /** Public CDN URL (public media only, once CLEAN and approved). */
  publicUrl: z.string().url().nullable(),
  createdAt: isoDateTimeSchema,
});
export type AssetDto = z.infer<typeof assetSchema>;

/** Short-lived (≤ 5 min) signed URL for private documents; every mint is audited. */
export const signedAssetUrlSchema = z.object({ url: z.string().url(), expiresAt: isoDateTimeSchema });
export type SignedAssetUrlDto = z.infer<typeof signedAssetUrlSchema>;

/** Per-role counts (§4.2): PRIMARY 1, GALLERY ≤ 8, VIDEO ≤ 1 (≤ 60 s). */
export const MEDIA_ROLE_LIMITS: Readonly<Record<z.infer<typeof mediaRoleSchema>, number>> = {
  PRIMARY: 1,
  GALLERY: 8,
  LABEL_FRONT: 1,
  LABEL_BACK: 1,
  NUTRITION_PANEL: 1,
  SIZE_CHART: 1,
  VIDEO: 1,
};

export const createProductMediaSchema = z
  .object({
    assetId: uuidSchema,
    role: mediaRoleSchema,
    variantId: uuidSchema.optional(),
    altText: z.string().trim().min(3).max(200),
    displayOrder: z.number().int().min(0).max(50).default(0),
    /** "3D render / prototype" disclosure badge. */
    isRender: z.boolean().default(false),
  })
  .strict();
export type CreateProductMediaInput = z.infer<typeof createProductMediaSchema>;

export const updateProductMediaSchema = z
  .object({
    role: mediaRoleSchema.optional(),
    altText: z.string().trim().min(3).max(200).optional(),
    displayOrder: z.number().int().min(0).max(50).optional(),
    isRender: z.boolean().optional(),
  })
  .strict();
export type UpdateProductMediaInput = z.infer<typeof updateProductMediaSchema>;

export const productMediaSchema = z.object({
  id: uuidSchema,
  productId: uuidSchema,
  variantId: uuidSchema.nullable(),
  assetId: uuidSchema,
  role: mediaRoleSchema,
  altText: z.string(),
  displayOrder: z.number().int(),
  isRender: z.boolean(),
  moderationStatus: mediaModerationStatusSchema,
  /** Public URL once approved; otherwise a short-lived signed URL for the owning org/admins. */
  url: z.string().url().nullable(),
  derivatives: z
    .object({
      thumb: z.string().url(),
      card: z.string().url(),
      detail: z.string().url(),
    })
    .nullable(),
});
export type ProductMediaDto = z.infer<typeof productMediaSchema>;

/** Product with variants and media (`GET /products/:productId`). */
export const productDetailSchema = productSchema.extend({
  variants: z.array(productVariantSchema),
  media: z.array(productMediaSchema),
});
export type ProductDetailDto = z.infer<typeof productDetailSchema>;

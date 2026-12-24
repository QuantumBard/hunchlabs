import { z } from 'zod';
import { attributionTouchSchema } from '../common/attribution.js';
import {
  kybDocumentStatusSchema,
  kycCheckStatusSchema,
  kycCheckTypeSchema,
  legalEntityTypeSchema,
  licenceVerificationStatusSchema,
  linkedAccountStatusSchema,
  gstRegistrationModeSchema,
  organisationAddressKindSchema,
  organisationStatusSchema,
  payoutAccountStatusSchema,
  sellerTierSchema,
  sellerVerificationStatusSchema,
} from '../common/commerce-enums.js';
import {
  bankAccountNumberSchema,
  cinOrLlpinSchema,
  fssaiSchema,
  gstEnrolmentIdSchema,
  gstinSchema,
  ifscSchema,
  indianStateCodeSchema,
  last4Schema,
  panSchema,
  pincodeSchema,
  udyamSchema,
} from '../common/india.js';
import { nonNegativeMoneyMinorSchema } from '../common/money.js';
import {
  emailSchema,
  isoDateTimeSchema,
  phoneE164Schema,
  slugSchema,
  uuidSchema,
} from '../common/primitives.js';

// ============================================================================
// Organisation (seller company) — Plan 02 §3.1 step 1, §11.1
// ============================================================================

/** Reserved slugs (Plan 02 §3.4); the API also checks a profanity/trademark deny-list. */
export const RESERVED_ORGANISATION_SLUGS = [
  'admin',
  'api',
  'b',
  'brands',
  'checkout',
  'orders',
  'workspace',
  'auth',
  'help',
  'legal',
  'hunchlabs',
  'account',
  'discover',
  'onboarding',
  's',
  'r',
  'public',
  'static',
  'www',
] as const;

export const organisationSlugSchema = slugSchema.refine(
  (slug) => !(RESERVED_ORGANISATION_SLUGS as readonly string[]).includes(slug),
  'This slug is reserved',
);

/** Bucketed onboarding answers (Plan 03 G22). Buckets only, never raw numbers or PII. */
export const sellerOnboardingProfileSchema = z
  .object({
    audienceSizeBucket: z.enum(['<500', '500-2k', '2k-10k', '10k-50k', '>50k']).optional(),
    mainChannels: z
      .array(z.enum(['whatsapp', 'instagram', 'youtube', 'website', 'offline_events', 'marketplaces', 'other']))
      .max(7)
      .optional(),
    plannedBatchMonth: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'YYYY-MM')
      .optional(),
    source: z.string().max(64).regex(/^[a-z0-9_]+$/).optional(),
  })
  .strict();
export type SellerOnboardingProfile = z.infer<typeof sellerOnboardingProfileSchema>;

/** `POST /organisations` (authenticated, phone verified). Creates org + OWNER membership + `SellerProfile(NOT_STARTED)`. */
export const createOrganisationSchema = z
  .object({
    displayName: z.string().trim().min(2).max(120),
    slug: organisationSlugSchema,
    legalEntityType: legalEntityTypeSchema,
    primaryCategoryId: uuidSchema,
    /** Home state (ISO suffix). For GST-unregistered sellers this restricts zones (I-11). */
    stateCode: indianStateCodeSchema,
    onboardingProfile: sellerOnboardingProfileSchema.optional(),
    attribution: attributionTouchSchema.optional(),
  })
  .strict();
export type CreateOrganisationInput = z.infer<typeof createOrganisationSchema>;

export const updateOrganisationSchema = z
  .object({
    displayName: z.string().trim().min(2).max(120).optional(),
    /** Only while `slugLockedAt` is null (locked when the first batch goes LIVE, §3.4). */
    slug: organisationSlugSchema.optional(),
    website: z.string().url().max(320).nullable().optional(),
    logoAssetId: uuidSchema.nullable().optional(),
    onboardingProfile: sellerOnboardingProfileSchema.optional(),
  })
  .strict();
export type UpdateOrganisationInput = z.infer<typeof updateOrganisationSchema>;

export const organisationSchema = z.object({
  id: uuidSchema,
  slug: z.string(),
  displayName: z.string(),
  legalEntityType: legalEntityTypeSchema.nullable(),
  status: organisationStatusSchema,
  primaryCategoryId: uuidSchema.nullable(),
  homeStateCode: indianStateCodeSchema.nullable(),
  website: z.string().nullable(),
  logoAssetId: uuidSchema.nullable(),
  slugLockedAt: isoDateTimeSchema.nullable(),
  verificationStatus: sellerVerificationStatusSchema,
  tier: sellerTierSchema,
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type OrganisationDto = z.infer<typeof organisationSchema>;

export const slugAvailabilityQuerySchema = z.object({ slug: z.string().min(1).max(64) });
export type SlugAvailabilityQuery = z.infer<typeof slugAvailabilityQuerySchema>;

export const slugAvailabilitySchema = z.object({
  slug: z.string(),
  available: z.boolean(),
  reason: z.enum(['TAKEN', 'RESERVED', 'INVALID', 'DENY_LISTED']).nullable(),
  suggestions: z.array(z.string()).max(5),
});
export type SlugAvailabilityDto = z.infer<typeof slugAvailabilitySchema>;

// ============================================================================
// Addresses and seller profile — Plan 02 §3.1 steps 2–3, §9.2 SellerProfile
// ============================================================================

export const organisationAddressInputSchema = z
  .object({
    line1: z.string().trim().min(3).max(200),
    line2: z.string().trim().max(200).optional(),
    city: z.string().trim().min(2).max(80),
    district: z.string().trim().max(80).optional(),
    stateCode: indianStateCodeSchema,
    pincode: pincodeSchema,
  })
  .strict();
export type OrganisationAddressInput = z.infer<typeof organisationAddressInputSchema>;

export const organisationAddressSchema = z.object({
  id: uuidSchema,
  kind: organisationAddressKindSchema,
  line1: z.string(),
  line2: z.string().nullable(),
  city: z.string(),
  district: z.string().nullable(),
  stateCode: indianStateCodeSchema,
  pincode: pincodeSchema,
  /** "GSTIN" | "MCA" | "MANUAL". */
  verifiedFrom: z.string().nullable(),
});
export type OrganisationAddressDto = z.infer<typeof organisationAddressSchema>;

export const sellerContactsSchema = z
  .object({
    /** Displayed publicly (CP E-Com Rules 5(3)(a), §4.4). */
    supportEmail: emailSchema,
    supportPhoneE164: phoneE164Schema,
    grievanceName: z.string().trim().min(2).max(120),
    grievanceDesignation: z.string().trim().min(2).max(80).optional(),
    grievanceEmail: emailSchema,
    grievancePhoneE164: phoneE164Schema,
  })
  .strict();
export type SellerContactsInput = z.infer<typeof sellerContactsSchema>;

/**
 * `PATCH /seller-profile` (`seller_profile:manage`). Drafts allowed; the submit
 * step validates completeness. PAN is write-only; editing a material field on a
 * VERIFIED profile moves it back to IN_REVIEW.
 */
export const updateSellerProfileSchema = z
  .object({
    legalName: z.string().trim().min(2).max(200).optional(),
    tradeName: z.string().trim().max(200).nullable().optional(),
    legalEntityType: legalEntityTypeSchema.optional(),
    pan: panSchema.optional(),
    gstMode: gstRegistrationModeSchema.optional(),
    gstin: gstinSchema.nullable().optional(),
    gstEnrolmentId: gstEnrolmentIdSchema.nullable().optional(),
    gstStateCode: indianStateCodeSchema.optional(),
    cinOrLlpin: cinOrLlpinSchema.nullable().optional(),
    udyamNumber: udyamSchema.nullable().optional(),
    registeredAddress: organisationAddressInputSchema.optional(),
    pickupAddress: organisationAddressInputSchema.optional(),
    returnAddress: organisationAddressInputSchema.optional(),
    contacts: sellerContactsSchema.optional(),
    authorisedSignatoryName: z.string().trim().min(2).max(120).optional(),
    authorisedSignatoryDesignation: z.string().trim().min(2).max(80).optional(),
    signatoryPan: panSchema.optional(),
  })
  .strict()
  .refine((v) => !(v.gstMode === 'UNREGISTERED_ENROLLED' && v.gstin), {
    message: 'GST-unregistered (enrolled) sellers have no GSTIN',
    path: ['gstin'],
  });
export type UpdateSellerProfileInput = z.infer<typeof updateSellerProfileSchema>;

export const sellerProfileSchema = z.object({
  organisationId: uuidSchema,
  legalName: z.string().nullable(),
  tradeName: z.string().nullable(),
  legalEntityType: legalEntityTypeSchema.nullable(),
  panLast4: last4Schema.nullable(),
  /** 4th PAN character (P, F, C, …). */
  panHolderType: z.string().length(1).nullable(),
  gstMode: gstRegistrationModeSchema.nullable(),
  gstin: z.string().nullable(),
  gstEnrolmentId: z.string().nullable(),
  gstStateCode: indianStateCodeSchema.nullable(),
  cinOrLlpin: z.string().nullable(),
  udyamNumber: z.string().nullable(),
  registeredAddress: organisationAddressSchema.nullable(),
  pickupAddress: organisationAddressSchema.nullable(),
  returnAddress: organisationAddressSchema.nullable(),
  supportEmail: z.string().nullable(),
  supportPhoneE164: z.string().nullable(),
  grievanceName: z.string().nullable(),
  grievanceDesignation: z.string().nullable(),
  grievanceEmail: z.string().nullable(),
  grievancePhoneE164: z.string().nullable(),
  authorisedSignatoryName: z.string().nullable(),
  authorisedSignatoryDesignation: z.string().nullable(),
  verificationStatus: sellerVerificationStatusSchema,
  verifiedAt: isoDateTimeSchema.nullable(),
  tier: sellerTierSchema,
  maxLiveBatches: z.number().int().nonnegative(),
  maxBatchTargetMinor: nonNegativeMoneyMinorSchema,
  riskHold: z.boolean(),
  updatedAt: isoDateTimeSchema,
});
export type SellerProfileDto = z.infer<typeof sellerProfileSchema>;

// ============================================================================
// KYC / KYB checks and documents — Plan 02 §3.5, §3.7, §11.1
// ============================================================================

/** `POST /seller-profile/checks/:type` bodies. Rate-limited to 5/day per check type. */
export const panCheckRequestSchema = z.object({ pan: panSchema, nameOnPan: z.string().trim().min(2).max(200) }).strict();
export const gstinCheckRequestSchema = z.object({ gstin: gstinSchema }).strict();
export const cinCheckRequestSchema = z.object({ cinOrLlpin: cinOrLlpinSchema }).strict();
export const udyamCheckRequestSchema = z.object({ udyamNumber: udyamSchema }).strict();
export const fssaiCheckRequestSchema = z.object({ fssaiNumber: fssaiSchema }).strict();
export type PanCheckRequest = z.infer<typeof panCheckRequestSchema>;
export type GstinCheckRequest = z.infer<typeof gstinCheckRequestSchema>;
export type CinCheckRequest = z.infer<typeof cinCheckRequestSchema>;
export type UdyamCheckRequest = z.infer<typeof udyamCheckRequestSchema>;
export type FssaiCheckRequest = z.infer<typeof fssaiCheckRequestSchema>;

/** Redacted result of one verification call (`KycCheck`, append-only). Never echoes PAN or account numbers. */
export const kycCheckSchema = z.object({
  id: uuidSchema,
  checkType: kycCheckTypeSchema,
  provider: z.string(),
  status: kycCheckStatusSchema,
  /** 0–100; ≥ 85 auto-pass, 60–84 manual review, < 60 reject (§8.1). */
  nameMatchScore: z.number().int().min(0).max(100).nullable(),
  /** Redacted provider summary (e.g. `{ gstStatus: 'Active', registrationType: 'Regular', stateCode: 'KA' }`). */
  resultSummary: z.record(z.union([z.string(), z.number(), z.boolean(), z.null()])),
  performedAt: isoDateTimeSchema,
  expiresAt: isoDateTimeSchema.nullable(),
});
export type KycCheckDto = z.infer<typeof kycCheckSchema>;

export const kybDocumentTypeSchema = z.enum([
  'PARTNERSHIP_DEED',
  'LLP_AGREEMENT',
  'CERTIFICATE_OF_INCORPORATION',
  'BOARD_RESOLUTION',
  'AUTHORISATION_LETTER',
  'GST_CERTIFICATE',
  'UDYAM_CERTIFICATE',
  'SHOP_LICENCE',
  'FSSAI_CERTIFICATE',
  'CANCELLED_CHEQUE',
  'ADDRESS_PROOF',
  'MOQ_QUOTATION',
  'OTHER',
]);
export type KybDocumentType = z.infer<typeof kybDocumentTypeSchema>;

/** `POST /seller-profile/documents`: an asset from an upload intent with purpose `KYB_DOC` (private bucket). */
export const attachKybDocumentSchema = z.object({ docType: kybDocumentTypeSchema, assetId: uuidSchema }).strict();
export type AttachKybDocumentInput = z.infer<typeof attachKybDocumentSchema>;

export const kybDocumentSchema = z.object({
  id: uuidSchema,
  docType: kybDocumentTypeSchema,
  assetId: uuidSchema,
  status: kybDocumentStatusSchema,
  rejectionReason: z.string().nullable(),
  createdAt: isoDateTimeSchema,
});
export type KybDocumentDto = z.infer<typeof kybDocumentSchema>;

export const complianceLicenceTypeSchema = z.enum(['FSSAI', 'COSMETICS_MANUFACTURING', 'BIS_R_NUMBER', 'OTHER']);
export type ComplianceLicenceType = z.infer<typeof complianceLicenceTypeSchema>;

export const upsertComplianceLicenceSchema = z
  .object({
    licenceType: complianceLicenceTypeSchema,
    number: z.string().trim().min(4).max(40),
    issuedTo: z.string().trim().min(2).max(200),
    validFrom: isoDateTimeSchema.optional(),
    validUntil: isoDateTimeSchema.optional(),
    /** e.g. FSSAI kind of business and premises address. */
    scope: z.record(z.string().max(500)).optional(),
    documentAssetId: uuidSchema.optional(),
  })
  .strict()
  .refine((v) => v.licenceType !== 'FSSAI' || /^\d{14}$/.test(v.number), {
    message: 'FSSAI numbers are 14 digits',
    path: ['number'],
  });
export type UpsertComplianceLicenceInput = z.infer<typeof upsertComplianceLicenceSchema>;

export const complianceLicenceSchema = z.object({
  id: uuidSchema,
  licenceType: complianceLicenceTypeSchema,
  number: z.string(),
  issuedTo: z.string(),
  validFrom: isoDateTimeSchema.nullable(),
  validUntil: isoDateTimeSchema.nullable(),
  verificationStatus: licenceVerificationStatusSchema,
  documentAssetId: uuidSchema.nullable(),
});
export type ComplianceLicenceDto = z.infer<typeof complianceLicenceSchema>;

// ============================================================================
// Payout account and PA linked account — Plan 02 §3.1 step 5, §8.1
// ============================================================================

/** `POST /payout-accounts` 🔑⬆ (OWNER). Runs penny-drop + name match; a changed account starts a 72 h cooling-off. */
export const createPayoutAccountSchema = z
  .object({
    accountHolderName: z.string().trim().min(2).max(200),
    accountNumber: bankAccountNumberSchema,
    ifsc: ifscSchema,
  })
  .strict();
export type CreatePayoutAccountInput = z.infer<typeof createPayoutAccountSchema>;

export const payoutAccountSchema = z.object({
  id: uuidSchema,
  accountHolderName: z.string(),
  accountLast4: z.string().regex(/^\d{4}$/),
  ifsc: z.string(),
  status: payoutAccountStatusSchema,
  isPrimary: z.boolean(),
  /** No release to an account changed in the last 72 h (§8.1). */
  coolingOffUntil: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type PayoutAccountDto = z.infer<typeof payoutAccountSchema>;

export const providerLinkedAccountSchema = z.object({
  id: uuidSchema,
  provider: z.string(),
  providerAccountId: z.string(),
  status: linkedAccountStatusSchema,
  payoutAccountId: uuidSchema,
  lastSyncedAt: isoDateTimeSchema.nullable(),
});
export type ProviderLinkedAccountDto = z.infer<typeof providerLinkedAccountSchema>;

// ============================================================================
// Agreements — Plan 02 §3.1 step 6
// ============================================================================

export const sellerAgreementCodeSchema = z.enum([
  'SELLER_AGREEMENT',
  'SELLER_UNDERTAKING_RULE_6',
  'PA_LINKED_ACCOUNT_TERMS',
]);
export type SellerAgreementCode = z.infer<typeof sellerAgreementCodeSchema>;

/** `POST /agreements/:code/accept` (OWNER/ADMIN). */
export const acceptAgreementSchema = z
  .object({ documentVersion: z.string().min(1).max(64), accepted: z.literal(true) })
  .strict();
export type AcceptAgreementInput = z.infer<typeof acceptAgreementSchema>;

export const agreementAcceptanceSchema = z.object({
  id: uuidSchema,
  documentCode: sellerAgreementCodeSchema,
  documentVersion: z.string(),
  acceptedByUserId: uuidSchema,
  acceptedAt: isoDateTimeSchema,
});
export type AgreementAcceptanceDto = z.infer<typeof agreementAcceptanceSchema>;

// ============================================================================
// Verification checklist and capabilities — Plan 02 §3.5–3.6
// ============================================================================

export const verificationChecklistItemCodeSchema = z.enum([
  'PAN_VERIFIED',
  'GST_OR_ENROLMENT',
  'CIN_LLPIN_ACTIVE',
  'ADDRESSES_COMPLETE',
  'SUPPORT_GRIEVANCE_CONTACTS',
  'CATEGORY_LICENCES',
  'PAYOUT_ACCOUNT_VERIFIED',
  'AGREEMENTS_ACCEPTED',
  'SANCTIONS_SCREENING',
]);
export type VerificationChecklistItemCode = z.infer<typeof verificationChecklistItemCodeSchema>;

export const verificationChecklistItemSchema = z.object({
  code: verificationChecklistItemCodeSchema,
  status: z.enum(['NOT_STARTED', 'PENDING', 'PASSED', 'FAILED', 'NOT_APPLICABLE', 'WARNING']),
  /** Reviewer notes visible to the seller. */
  note: z.string().nullable(),
});
export type VerificationChecklistItem = z.infer<typeof verificationChecklistItemSchema>;

/** Capabilities matrix per verification state and tier (§3.6). Caps come from config, not constants. */
export const sellerCapabilitiesSchema = z.object({
  canInviteTeam: z.boolean(),
  canCreateProducts: z.boolean(),
  canSubmitProducts: z.boolean(),
  canSubmitBatches: z.boolean(),
  canPreviewBuyerPage: z.boolean(),
  canPublishBatches: z.boolean(),
  brandPageIndexed: z.boolean(),
  maxLiveBatches: z.number().int().nonnegative(),
  maxBatchTargetMinor: nonNegativeMoneyMinorSchema,
  maxAdvanceBps: z.number().int().min(0).max(10_000),
});
export type SellerCapabilities = z.infer<typeof sellerCapabilitiesSchema>;

/** `GET /seller-profile/verification`. */
export const sellerVerificationSchema = z.object({
  organisationId: uuidSchema,
  verificationStatus: sellerVerificationStatusSchema,
  tier: sellerTierSchema,
  checklist: z.array(verificationChecklistItemSchema),
  sellerVisibleNotes: z.string().nullable(),
  capabilities: sellerCapabilitiesSchema,
  submittedAt: isoDateTimeSchema.nullable(),
  slaDueAt: isoDateTimeSchema.nullable(),
});
export type SellerVerificationDto = z.infer<typeof sellerVerificationSchema>;

/** `POST /seller-profile/submit` (OWNER) — explicit confirmation of the Rule-6 accuracy undertaking. */
export const submitSellerProfileSchema = z.object({ confirmAccuracy: z.literal(true) }).strict();
export type SubmitSellerProfileInput = z.infer<typeof submitSellerProfileSchema>;

/** `GET /agreements`: each seller agreement, its version in force and this organisation's acceptance of it. */
export const sellerAgreementStatusSchema = z.object({
  code: sellerAgreementCodeSchema,
  currentVersion: z.string(),
  /** Latest acceptance of `currentVersion` by a member of this organisation; null when not accepted. */
  acceptance: agreementAcceptanceSchema.nullable(),
});
export type SellerAgreementStatusDto = z.infer<typeof sellerAgreementStatusSchema>;

import { z } from 'zod';

/**
 * Commerce enums (Plan 02 §9.2, §10). Values are shared verbatim with the Prisma
 * enums in `packages/database` and the state machines in `packages/domain`;
 * changing one requires changing all three.
 */

// ---------- State machines (Plan 02 §10) ----------
export const sellerVerificationStatusSchema = z.enum([
  'NOT_STARTED',
  'SUBMITTED',
  'IN_REVIEW',
  'CHANGES_REQUESTED',
  'VERIFIED',
  'REJECTED',
  'SUSPENDED',
  'OFFBOARDED',
]);
export type SellerVerificationStatus = z.infer<typeof sellerVerificationStatusSchema>;

export const productStatusSchema = z.enum([
  'DRAFT',
  'IN_REVIEW',
  'CHANGES_REQUESTED',
  'APPROVED',
  'REJECTED',
  'ARCHIVED',
]);
export type ProductStatus = z.infer<typeof productStatusSchema>;

export const batchStatusSchema = z.enum([
  'DRAFT',
  'IN_REVIEW',
  'CHANGES_REQUESTED',
  'APPROVED',
  'REJECTED',
  'SCHEDULED',
  'LIVE',
  'PAUSED',
  'CLOSING',
  'COLLECTING',
  'FUNDED',
  'FAILED',
  'IN_PRODUCTION',
  'DISPATCHING',
  'DISPATCHED',
  'DELIVERED',
  'SETTLED',
  'CANCELLED',
  'REFUNDING',
  'REFUNDED',
]);
export type BatchStatus = z.infer<typeof batchStatusSchema>;

export const preorderStatusSchema = z.enum([
  'RESERVED',
  'PAYMENT_REQUESTED',
  'PENDING_PAYMENT',
  'PAYMENT_FAILED',
  'EXPIRED',
  'LAPSED',
  'CANCELLED_BY_BUYER',
  'CONFIRMED',
  'LOCKED',
  'SHIPPED',
  'DELIVERY_EXCEPTION',
  'DELIVERED',
  'COMPLETED',
  'REFUNDING',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
]);
export type PreorderStatus = z.infer<typeof preorderStatusSchema>;

export const paymentStatusSchema = z.enum([
  'CREATED',
  'AUTHORIZED',
  'CAPTURED',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
  'FAILED',
  'DISPUTED',
]);
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;

export const refundStatusSchema = z.enum([
  'PENDING',
  'PROCESSING',
  'PROCESSED',
  'FAILED',
  'MANUAL_REQUIRED',
  'PROCESSED_MANUALLY',
]);
export type RefundStatus = z.infer<typeof refundStatusSchema>;

export const payoutStatusSchema = z.enum([
  'SCHEDULED',
  'AWAITING_APPROVAL',
  'APPROVED',
  'RELEASING',
  'RELEASED',
  'FAILED',
  'CANCELLED',
  'CLAWED_BACK',
]);
export type PayoutStatus = z.infer<typeof payoutStatusSchema>;

export const shipmentStatusSchema = z.enum([
  'PENDING',
  'LABEL_CREATED',
  'HANDED_OVER',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'DELIVERY_FAILED',
  'RTO_IN_TRANSIT',
  'RTO_DELIVERED',
  'LOST',
  'DAMAGED',
]);
export type ShipmentStatus = z.infer<typeof shipmentStatusSchema>;

export const grievanceStatusSchema = z.enum([
  'OPEN',
  'ACKNOWLEDGED',
  'IN_PROGRESS',
  'AWAITING_BUYER',
  'RESOLVED',
  'CLOSED',
  'ESCALATED',
]);
export type GrievanceStatus = z.infer<typeof grievanceStatusSchema>;

export const manifestStatusSchema = z.enum(['DRAFT', 'LOCKED', 'IN_PROGRESS', 'COMPLETED']);
export type ManifestStatus = z.infer<typeof manifestStatusSchema>;

export const termsVersionStatusSchema = z.enum(['DRAFT', 'PUBLISHED', 'SUPERSEDED']);
export type TermsVersionStatus = z.infer<typeof termsVersionStatusSchema>;

export const chargebackStatusSchema = z.enum(['OPEN', 'EVIDENCE_SUBMITTED', 'WON', 'LOST', 'ACCEPTED']);
export type ChargebackStatus = z.infer<typeof chargebackStatusSchema>;

// ---------- Seller organisation (Plan 02 §3) ----------
export const legalEntityTypeSchema = z.enum([
  'INDIVIDUAL',
  'SOLE_PROPRIETORSHIP',
  'PARTNERSHIP',
  'LLP',
  'PRIVATE_LIMITED',
  'ONE_PERSON_COMPANY',
  'PUBLIC_LIMITED',
]);
export type LegalEntityType = z.infer<typeof legalEntityTypeSchema>;

export const gstRegistrationModeSchema = z.enum(['REGULAR', 'COMPOSITION', 'UNREGISTERED_ENROLLED']);
export type GstRegistrationMode = z.infer<typeof gstRegistrationModeSchema>;

export const sellerTierSchema = z.enum(['NEW', 'ESTABLISHED', 'TRUSTED']);
export type SellerTier = z.infer<typeof sellerTierSchema>;

export const organisationStatusSchema = z.enum(['ACTIVE', 'SUSPENDED', 'OFFBOARDED']);
export type OrganisationStatus = z.infer<typeof organisationStatusSchema>;

export const organisationAddressKindSchema = z.enum(['REGISTERED', 'PICKUP', 'RETURN', 'WAREHOUSE']);
export type OrganisationAddressKind = z.infer<typeof organisationAddressKindSchema>;

export const payoutAccountStatusSchema = z.enum([
  'PENDING_VERIFICATION',
  'VERIFIED',
  'NAME_MISMATCH_REVIEW',
  'FAILED',
  'DISABLED',
]);
export type PayoutAccountStatus = z.infer<typeof payoutAccountStatusSchema>;

export const linkedAccountStatusSchema = z.enum([
  'CREATED',
  'UNDER_REVIEW',
  'NEEDS_CLARIFICATION',
  'ACTIVATED',
  'SUSPENDED',
]);
export type LinkedAccountStatus = z.infer<typeof linkedAccountStatusSchema>;

export const kycCheckTypeSchema = z.enum([
  'PAN',
  'GSTIN',
  'CIN_LLPIN',
  'UDYAM',
  'BANK_ACCOUNT',
  'FSSAI',
  'DIGILOCKER',
  'NAME_MATCH',
]);
export type KycCheckType = z.infer<typeof kycCheckTypeSchema>;

export const kycCheckStatusSchema = z.enum(['PENDING', 'PASSED', 'FAILED', 'MISMATCH', 'ERROR']);
export type KycCheckStatus = z.infer<typeof kycCheckStatusSchema>;

export const kybDocumentStatusSchema = z.enum(['PENDING', 'ACCEPTED', 'REJECTED']);
export type KybDocumentStatus = z.infer<typeof kybDocumentStatusSchema>;

export const licenceVerificationStatusSchema = z.enum(['PENDING', 'VERIFIED', 'REJECTED', 'EXPIRED']);
export type LicenceVerificationStatus = z.infer<typeof licenceVerificationStatusSchema>;

export const sellerFeeCreditSourceSchema = z.enum([
  'FOUNDING_10',
  'FOUNDING_50',
  'REFERRAL_REFEREE',
  'REFERRAL_REFERRER',
]);
export type SellerFeeCreditSource = z.infer<typeof sellerFeeCreditSourceSchema>;

// ---------- Catalogue and media (Plan 02 §4) ----------
export const categoryStatusSchema = z.enum(['ACTIVE', 'HIDDEN', 'PROHIBITED']);
export type CategoryStatus = z.infer<typeof categoryStatusSchema>;

export const fulfilmentClassSchema = z.enum([
  'AMBIENT_FOOD',
  'APPAREL',
  'HOME_NONELECTRICAL',
  'COSMETICS',
  'ELECTRONICS',
]);
export type FulfilmentClass = z.infer<typeof fulfilmentClassSchema>;

export const productVariantStatusSchema = z.enum(['ACTIVE', 'DISCONTINUED']);
export type ProductVariantStatus = z.infer<typeof productVariantStatusSchema>;

export const mediaRoleSchema = z.enum([
  'PRIMARY',
  'GALLERY',
  'LABEL_FRONT',
  'LABEL_BACK',
  'NUTRITION_PANEL',
  'SIZE_CHART',
  'VIDEO',
]);
export type MediaRole = z.infer<typeof mediaRoleSchema>;

export const mediaModerationStatusSchema = z.enum(['PENDING', 'APPROVED', 'REJECTED']);
export type MediaModerationStatus = z.infer<typeof mediaModerationStatusSchema>;

export const assetPurposeSchema = z.enum([
  'PRODUCT_MEDIA',
  'LABEL',
  'BATCH_UPDATE',
  'KYB_DOC',
  'POD',
  'GRIEVANCE_EVIDENCE',
  'MANIFEST_EXPORT',
  'INVOICE',
  'AVATAR',
  'OTHER',
]);
export type AssetPurpose = z.infer<typeof assetPurposeSchema>;

export const assetVisibilitySchema = z.enum(['PRIVATE', 'PUBLIC']);
export type AssetVisibility = z.infer<typeof assetVisibilitySchema>;

export const assetScanStatusSchema = z.enum(['PENDING', 'CLEAN', 'QUARANTINED', 'FAILED']);
export type AssetScanStatus = z.infer<typeof assetScanStatusSchema>;

// ---------- Batches and pre-orders (Plan 02 §5, §8) ----------
export const batchPaymentModeSchema = z.enum(['HELD_UPFRONT', 'RESERVE_THEN_PAY', 'UPI_BLOCK']);
export type BatchPaymentMode = z.infer<typeof batchPaymentModeSchema>;

export const preorderRiskStatusSchema = z.enum(['CLEAR', 'HELD', 'VOIDED']);
export type PreorderRiskStatus = z.infer<typeof preorderRiskStatusSchema>;

export const amendmentTypeSchema = z.enum(['CUTOFF_EXTENSION', 'DISPATCH_DELAY', 'EARLY_CLOSE']);
export type AmendmentType = z.infer<typeof amendmentTypeSchema>;

export const amendmentOutcomeSchema = z.enum(['CONTINUE', 'REFUND']);
export type AmendmentOutcome = z.infer<typeof amendmentOutcomeSchema>;

// ---------- Payments, refunds, payouts, ledger (Plan 02 §6) ----------
export const paymentPurposeSchema = z.enum(['PREORDER', 'PLATFORM_CHARGE']);
export type PaymentPurpose = z.infer<typeof paymentPurposeSchema>;

export const transferKindSchema = z.enum(['ADVANCE', 'MAIN', 'HOLDBACK']);
export type TransferKind = z.infer<typeof transferKindSchema>;

export const transferStatusSchema = z.enum([
  'CREATED',
  'ON_HOLD',
  'RELEASED',
  'SETTLED',
  'PARTIALLY_REVERSED',
  'REVERSED',
  'FAILED',
]);
export type TransferStatus = z.infer<typeof transferStatusSchema>;

export const refundReasonSchema = z.enum([
  'BUYER_CANCELLED',
  'BATCH_FAILED',
  'BATCH_CANCELLED',
  'FRAUD_VOID',
  'DELAY_OPT_OUT',
  'DISPATCH_DEADLINE_MISSED',
  'DELIVERY_EXCEPTION',
  'GRIEVANCE_UPHELD',
  'LATE_PAYMENT_CAPTURE',
  'RTO',
  'ADMIN_ADJUSTMENT',
]);
export type RefundReason = z.infer<typeof refundReasonSchema>;

export const payoutTypeSchema = z.enum(['PRODUCTION_ADVANCE', 'DISPATCH_RELEASE', 'HOLDBACK_RELEASE']);
export type PayoutType = z.infer<typeof payoutTypeSchema>;

export const invoiceKindSchema = z.enum([
  'TAX_INVOICE',
  'BILL_OF_SUPPLY',
  'RECEIPT_VOUCHER',
  'REFUND_VOUCHER',
  'CREDIT_NOTE',
]);
export type InvoiceKind = z.infer<typeof invoiceKindSchema>;

export const taxWithholdingKindSchema = z.enum(['TCS', 'TDS']);
export type TaxWithholdingKind = z.infer<typeof taxWithholdingKindSchema>;

export const ledgerAccountSchema = z.enum([
  'PROVIDER_CLEARING',
  'BUYER_LIABILITY',
  'SELLER_ON_HOLD',
  'SELLER_PAYABLE',
  'PLATFORM_FEE_REVENUE',
  'GST_OUTPUT_ON_FEE',
  'TCS_PAYABLE',
  'TDS_PAYABLE',
  'GATEWAY_FEE_EXPENSE',
  'GST_INPUT_CREDIT',
  'PLATFORM_CASH',
  'CHARGEBACK_LOSS',
  'BUYER_PROTECTION_RESERVE',
]);
export type LedgerAccount = z.infer<typeof ledgerAccountSchema>;

export const ledgerJournalTypeSchema = z.enum([
  'PAYMENT_CAPTURED',
  'REFUND_PROCESSED',
  'GATEWAY_FEE',
  'REVENUE_RECOGNISED',
  'PAYOUT_RELEASED',
  'CHARGEBACK',
  'REVERSAL',
  'RESERVE_FUNDED',
  'ADJUSTMENT',
]);
export type LedgerJournalType = z.infer<typeof ledgerJournalTypeSchema>;

// ---------- Dispatch (Plan 02 §7) ----------
export const shipmentAggregatorSchema = z.enum(['MANUAL', 'SHIPROCKET']);
export type ShipmentAggregator = z.infer<typeof shipmentAggregatorSchema>;

// ---------- Trust & safety, grievances, moderation (Plan 02 §4.5, §8) ----------
export const grievanceCategorySchema = z.enum([
  'NOT_DELIVERED',
  'DAMAGED',
  'WRONG_ITEM',
  'QUALITY',
  'REFUND_DELAY',
  'LISTING_CONCERN',
  'OTHER',
]);
export type GrievanceCategory = z.infer<typeof grievanceCategorySchema>;

export const riskSignalCodeSchema = z.enum([
  'SELLER_MEMBER_PURCHASE',
  'LINKED_TO_SELLER',
  'SHARED_INSTRUMENT',
  'ADDRESS_CLUSTER',
  'CONCENTRATION',
  'LATE_SURGE',
  'NEW_ACCOUNT_VELOCITY',
]);
export type RiskSignalCode = z.infer<typeof riskSignalCodeSchema>;

export const moderationSubjectTypeSchema = z.enum([
  'SELLER_KYB',
  'PRODUCT',
  'BATCH_TERMS',
  'MEDIA',
  'MINOR_TERMS',
  'RISK',
  'REVIEW',
]);
export type ModerationSubjectType = z.infer<typeof moderationSubjectTypeSchema>;

export const moderationStatusSchema = z.enum(['OPEN', 'IN_REVIEW', 'RESOLVED', 'CLOSED']);
export type ModerationStatus = z.infer<typeof moderationStatusSchema>;

export const moderationDecisionValueSchema = z.enum(['APPROVE', 'REQUEST_CHANGES', 'REJECT']);
export type ModerationDecisionValue = z.infer<typeof moderationDecisionValueSchema>;

export const reviewModerationStatusSchema = z.enum(['PENDING', 'APPROVED', 'REJECTED']);
export type ReviewModerationStatus = z.infer<typeof reviewModerationStatusSchema>;

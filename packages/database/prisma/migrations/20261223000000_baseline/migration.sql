-- HunchLabs baseline (squashed, 2026-12-23). Replaces 20261214130341_init (research schema).
-- Part 1 is generated: prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script
-- Part 2 (HAND-WRITTEN SQL) follows the generated DDL.

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'PENDING_DELETION', 'DELETED');

-- CreateEnum
CREATE TYPE "UserIntent" AS ENUM ('BUYER', 'SELLER');

-- CreateEnum
CREATE TYPE "OrganisationRole" AS ENUM ('OWNER', 'ADMIN', 'MANAGER', 'OPERATIONS', 'VIEWER');

-- CreateEnum
CREATE TYPE "PlatformRole" AS ENUM ('SUPPORT', 'MODERATOR', 'FINANCE', 'SUPER_ADMIN');

-- CreateEnum
CREATE TYPE "MembershipStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'REMOVED');

-- CreateEnum
CREATE TYPE "DataRequestType" AS ENUM ('ACCESS', 'CORRECTION', 'ERASURE', 'GRIEVANCE', 'NOMINATION');

-- CreateEnum
CREATE TYPE "DataRequestStatus" AS ENUM ('RECEIVED', 'PENDING_BLOCKERS', 'IN_PROGRESS', 'COMPLETED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "WaitlistRole" AS ENUM ('BUYER', 'SELLER');

-- CreateEnum
CREATE TYPE "WaitlistStatus" AS ENUM ('WAITING', 'INVITED', 'CONVERTED', 'REMOVED');

-- CreateEnum
CREATE TYPE "ReferralOwnerType" AS ENUM ('USER', 'ORGANISATION');

-- CreateEnum
CREATE TYPE "ReferralAttributionStatus" AS ENUM ('PENDING', 'QUALIFIED', 'REWARDED', 'VOIDED');

-- CreateEnum
CREATE TYPE "OrganisationStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'OFFBOARDED');

-- CreateEnum
CREATE TYPE "LegalEntityType" AS ENUM ('INDIVIDUAL', 'SOLE_PROPRIETORSHIP', 'PARTNERSHIP', 'LLP', 'PRIVATE_LIMITED', 'ONE_PERSON_COMPANY', 'PUBLIC_LIMITED');

-- CreateEnum
CREATE TYPE "SellerVerificationStatus" AS ENUM ('NOT_STARTED', 'SUBMITTED', 'IN_REVIEW', 'CHANGES_REQUESTED', 'VERIFIED', 'REJECTED', 'SUSPENDED', 'OFFBOARDED');

-- CreateEnum
CREATE TYPE "GstRegistrationMode" AS ENUM ('REGULAR', 'COMPOSITION', 'UNREGISTERED_ENROLLED');

-- CreateEnum
CREATE TYPE "SellerTier" AS ENUM ('NEW', 'ESTABLISHED', 'TRUSTED');

-- CreateEnum
CREATE TYPE "OrganisationAddressKind" AS ENUM ('REGISTERED', 'PICKUP', 'RETURN', 'WAREHOUSE');

-- CreateEnum
CREATE TYPE "KycCheckType" AS ENUM ('PAN', 'GSTIN', 'CIN_LLPIN', 'UDYAM', 'BANK_ACCOUNT', 'FSSAI', 'DIGILOCKER', 'NAME_MATCH');

-- CreateEnum
CREATE TYPE "KycCheckStatus" AS ENUM ('PENDING', 'PASSED', 'FAILED', 'MISMATCH', 'ERROR');

-- CreateEnum
CREATE TYPE "KybDocumentStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "LicenceVerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "PayoutAccountStatus" AS ENUM ('PENDING_VERIFICATION', 'VERIFIED', 'NAME_MISMATCH_REVIEW', 'FAILED', 'DISABLED');

-- CreateEnum
CREATE TYPE "LinkedAccountStatus" AS ENUM ('CREATED', 'UNDER_REVIEW', 'NEEDS_CLARIFICATION', 'ACTIVATED', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "CategoryStatus" AS ENUM ('ACTIVE', 'HIDDEN', 'PROHIBITED');

-- CreateEnum
CREATE TYPE "FulfilmentClass" AS ENUM ('AMBIENT_FOOD', 'APPAREL', 'HOME_NONELECTRICAL', 'COSMETICS', 'ELECTRONICS');

-- CreateEnum
CREATE TYPE "ProductStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ProductVariantStatus" AS ENUM ('ACTIVE', 'DISCONTINUED');

-- CreateEnum
CREATE TYPE "MediaRole" AS ENUM ('PRIMARY', 'GALLERY', 'LABEL_FRONT', 'LABEL_BACK', 'NUTRITION_PANEL', 'SIZE_CHART', 'VIDEO');

-- CreateEnum
CREATE TYPE "MediaModerationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "AssetPurpose" AS ENUM ('PRODUCT_MEDIA', 'LABEL', 'BATCH_UPDATE', 'KYB_DOC', 'POD', 'GRIEVANCE_EVIDENCE', 'MANIFEST_EXPORT', 'INVOICE', 'AVATAR', 'OTHER');

-- CreateEnum
CREATE TYPE "AssetVisibility" AS ENUM ('PRIVATE', 'PUBLIC');

-- CreateEnum
CREATE TYPE "AssetScanStatus" AS ENUM ('PENDING', 'CLEAN', 'QUARANTINED', 'FAILED');

-- CreateEnum
CREATE TYPE "BatchStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED', 'SCHEDULED', 'LIVE', 'PAUSED', 'CLOSING', 'COLLECTING', 'FUNDED', 'FAILED', 'IN_PRODUCTION', 'DISPATCHING', 'DISPATCHED', 'DELIVERED', 'SETTLED', 'CANCELLED', 'REFUNDING', 'REFUNDED');

-- CreateEnum
CREATE TYPE "BatchPaymentMode" AS ENUM ('HELD_UPFRONT', 'RESERVE_THEN_PAY', 'UPI_BLOCK');

-- CreateEnum
CREATE TYPE "TermsVersionStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "AmendmentType" AS ENUM ('CUTOFF_EXTENSION', 'DISPATCH_DELAY', 'EARLY_CLOSE');

-- CreateEnum
CREATE TYPE "AmendmentOutcome" AS ENUM ('CONTINUE', 'REFUND');

-- CreateEnum
CREATE TYPE "PreorderStatus" AS ENUM ('RESERVED', 'PAYMENT_REQUESTED', 'PENDING_PAYMENT', 'PAYMENT_FAILED', 'EXPIRED', 'LAPSED', 'CANCELLED_BY_BUYER', 'CONFIRMED', 'LOCKED', 'SHIPPED', 'DELIVERY_EXCEPTION', 'DELIVERED', 'COMPLETED', 'REFUNDING', 'PARTIALLY_REFUNDED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "PreorderRiskStatus" AS ENUM ('CLEAR', 'HELD', 'VOIDED');

-- CreateEnum
CREATE TYPE "PaymentPurpose" AS ENUM ('PREORDER', 'PLATFORM_CHARGE');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('CREATED', 'AUTHORIZED', 'CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED', 'FAILED', 'DISPUTED');

-- CreateEnum
CREATE TYPE "TransferKind" AS ENUM ('ADVANCE', 'MAIN', 'HOLDBACK');

-- CreateEnum
CREATE TYPE "TransferStatus" AS ENUM ('CREATED', 'ON_HOLD', 'RELEASED', 'SETTLED', 'PARTIALLY_REVERSED', 'REVERSED', 'FAILED');

-- CreateEnum
CREATE TYPE "RefundReason" AS ENUM ('BUYER_CANCELLED', 'BATCH_FAILED', 'BATCH_CANCELLED', 'FRAUD_VOID', 'DELAY_OPT_OUT', 'DISPATCH_DEADLINE_MISSED', 'DELIVERY_EXCEPTION', 'GRIEVANCE_UPHELD', 'LATE_PAYMENT_CAPTURE', 'RTO', 'ADMIN_ADJUSTMENT');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('PENDING', 'PROCESSING', 'PROCESSED', 'FAILED', 'MANUAL_REQUIRED', 'PROCESSED_MANUALLY');

-- CreateEnum
CREATE TYPE "RefundObligationStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'ESCALATED');

-- CreateEnum
CREATE TYPE "PayoutType" AS ENUM ('PRODUCTION_ADVANCE', 'DISPATCH_RELEASE', 'HOLDBACK_RELEASE');

-- CreateEnum
CREATE TYPE "PayoutStatus" AS ENUM ('SCHEDULED', 'AWAITING_APPROVAL', 'APPROVED', 'RELEASING', 'RELEASED', 'FAILED', 'CANCELLED', 'CLAWED_BACK');

-- CreateEnum
CREATE TYPE "PlatformChargeStatus" AS ENUM ('PENDING', 'PAID', 'WAIVED', 'REFUNDED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SellerFeeCreditSource" AS ENUM ('FOUNDING_10', 'FOUNDING_50', 'REFERRAL_REFEREE', 'REFERRAL_REFERRER');

-- CreateEnum
CREATE TYPE "LedgerAccount" AS ENUM ('PROVIDER_CLEARING', 'BUYER_LIABILITY', 'SELLER_ON_HOLD', 'SELLER_PAYABLE', 'PLATFORM_FEE_REVENUE', 'GST_OUTPUT_ON_FEE', 'TCS_PAYABLE', 'TDS_PAYABLE', 'GATEWAY_FEE_EXPENSE', 'GST_INPUT_CREDIT', 'PLATFORM_CASH', 'CHARGEBACK_LOSS', 'BUYER_PROTECTION_RESERVE');

-- CreateEnum
CREATE TYPE "LedgerJournalType" AS ENUM ('PAYMENT_CAPTURED', 'REFUND_PROCESSED', 'GATEWAY_FEE', 'REVENUE_RECOGNISED', 'PAYOUT_RELEASED', 'CHARGEBACK', 'REVERSAL', 'RESERVE_FUNDED', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "InvoiceKind" AS ENUM ('TAX_INVOICE', 'BILL_OF_SUPPLY', 'RECEIPT_VOUCHER', 'REFUND_VOUCHER', 'CREDIT_NOTE');

-- CreateEnum
CREATE TYPE "TaxWithholdingKind" AS ENUM ('TCS', 'TDS');

-- CreateEnum
CREATE TYPE "ManifestStatus" AS ENUM ('DRAFT', 'LOCKED', 'IN_PROGRESS', 'COMPLETED');

-- CreateEnum
CREATE TYPE "ShipmentStatus" AS ENUM ('PENDING', 'LABEL_CREATED', 'HANDED_OVER', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED', 'RTO_IN_TRANSIT', 'RTO_DELIVERED', 'LOST', 'DAMAGED');

-- CreateEnum
CREATE TYPE "ShipmentAggregator" AS ENUM ('MANUAL', 'SHIPROCKET');

-- CreateEnum
CREATE TYPE "RiskSignalCode" AS ENUM ('SELLER_MEMBER_PURCHASE', 'LINKED_TO_SELLER', 'SHARED_INSTRUMENT', 'ADDRESS_CLUSTER', 'CONCENTRATION', 'LATE_SURGE', 'NEW_ACCOUNT_VELOCITY');

-- CreateEnum
CREATE TYPE "GrievanceCategory" AS ENUM ('NOT_DELIVERED', 'DAMAGED', 'WRONG_ITEM', 'QUALITY', 'REFUND_DELAY', 'LISTING_CONCERN', 'OTHER');

-- CreateEnum
CREATE TYPE "GrievanceStatus" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'AWAITING_BUYER', 'RESOLVED', 'CLOSED', 'ESCALATED');

-- CreateEnum
CREATE TYPE "ChargebackStatus" AS ENUM ('OPEN', 'EVIDENCE_SUBMITTED', 'WON', 'LOST', 'ACCEPTED');

-- CreateEnum
CREATE TYPE "ReviewModerationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ModerationSubjectType" AS ENUM ('SELLER_KYB', 'PRODUCT', 'BATCH_TERMS', 'MEDIA', 'MINOR_TERMS', 'RISK', 'REVIEW');

-- CreateEnum
CREATE TYPE "ModerationStatus" AS ENUM ('OPEN', 'IN_REVIEW', 'RESOLVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "ModerationDecision" AS ENUM ('APPROVE', 'REQUEST_CHANGES', 'REJECT');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "auth_provider" VARCHAR(32) NOT NULL DEFAULT 'supabase',
    "auth_subject_id" VARCHAR(128) NOT NULL,
    "email_normalized" VARCHAR(320),
    "email_verified_at" TIMESTAMPTZ(6),
    "phone_e164" VARCHAR(20),
    "phone_verified_at" TIMESTAMPTZ(6),
    "name" VARCHAR(160),
    "avatar_asset_id" UUID,
    "locale" VARCHAR(16) NOT NULL DEFAULT 'en-IN',
    "primary_intent" "UserIntent",
    "age_confirmed_at" TIMESTAMPTZ(6),
    "seller_access_granted_at" TIMESTAMPTZ(6),
    "anonymous_id" UUID,
    "first_touch" JSONB,
    "last_touch" JSONB,
    "signup_method" VARCHAR(32),
    "last_seen_at" TIMESTAMPTZ(6),
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "suspended_at" TIMESTAMPTZ(6),
    "suspended_reason" VARCHAR(200),
    "deletion_requested_at" TIMESTAMPTZ(6),
    "deletion_scheduled_for" TIMESTAMPTZ(6),
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_identities" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "provider" VARCHAR(32) NOT NULL,
    "provider_subject_id" VARCHAR(128) NOT NULL,
    "last_sign_in_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_identities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "buyer_profiles" (
    "user_id" UUID NOT NULL,
    "city" VARCHAR(80),
    "state_code" VARCHAR(8),
    "interests" JSONB NOT NULL DEFAULT '[]',
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "buyer_profiles_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "platform_role_assignments" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "PlatformRole" NOT NULL,
    "granted_by_id" UUID NOT NULL,
    "granted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_by_id" UUID,
    "revoked_at" TIMESTAMPTZ(6),
    "reason" VARCHAR(300),

    CONSTRAINT "platform_role_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memberships" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "OrganisationRole" NOT NULL,
    "status" "MembershipStatus" NOT NULL DEFAULT 'ACTIVE',
    "invited_by_id" UUID,
    "joined_at" TIMESTAMPTZ(6),
    "removed_at" TIMESTAMPTZ(6),
    "removed_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invitations" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "email_normalized" VARCHAR(320) NOT NULL,
    "role" "OrganisationRole" NOT NULL,
    "token_hash" VARCHAR(128) NOT NULL,
    "invited_by_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "accepted_at" TIMESTAMPTZ(6),
    "accepted_by_user_id" UUID,
    "revoked_at" TIMESTAMPTZ(6),
    "revoked_by_id" UUID,
    "last_sent_at" TIMESTAMPTZ(6),
    "send_count" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consent_records" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "subject_type" VARCHAR(32) NOT NULL,
    "subject_id" UUID NOT NULL,
    "purpose" VARCHAR(64) NOT NULL,
    "channel" VARCHAR(16),
    "action" VARCHAR(16) NOT NULL,
    "notice_version" VARCHAR(64) NOT NULL,
    "surface" VARCHAR(64) NOT NULL,
    "evidence" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "consent_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppression_records" (
    "id" UUID NOT NULL,
    "contact_hash" VARCHAR(128) NOT NULL,
    "channel" VARCHAR(16) NOT NULL,
    "scope" VARCHAR(32) NOT NULL DEFAULT 'marketing',
    "reason_code" VARCHAR(64) NOT NULL,
    "user_id" UUID,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6),

    CONSTRAINT "suppression_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "data_principal_requests" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "type" "DataRequestType" NOT NULL,
    "status" "DataRequestStatus" NOT NULL DEFAULT 'RECEIVED',
    "details" JSONB NOT NULL DEFAULT '{}',
    "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "due_by" TIMESTAMPTZ(6) NOT NULL,
    "resolved_at" TIMESTAMPTZ(6),
    "handled_by_id" UUID,

    CONSTRAINT "data_principal_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "waitlist_entries" (
    "id" UUID NOT NULL,
    "role" "WaitlistRole" NOT NULL,
    "email_normalized" VARCHAR(320),
    "phone_e164" VARCHAR(20),
    "name" VARCHAR(160),
    "brand" VARCHAR(160),
    "category_hint" VARCHAR(80),
    "city" VARCHAR(80),
    "audience_size_bucket" VARCHAR(16),
    "planned_month" VARCHAR(7),
    "source" VARCHAR(64),
    "referrer_code" VARCHAR(32),
    "anonymous_id" UUID,
    "attribution" JSONB,
    "score" INTEGER,
    "status" "WaitlistStatus" NOT NULL DEFAULT 'WAITING',
    "invite_code_id" UUID,
    "converted_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "waitlist_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invite_codes" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "role" "WaitlistRole" NOT NULL,
    "cohort" VARCHAR(64),
    "max_uses" INTEGER NOT NULL DEFAULT 1,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMPTZ(6),
    "disabled_at" TIMESTAMPTZ(6),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invite_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "referral_codes" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "owner_type" "ReferralOwnerType" NOT NULL,
    "owner_id" UUID NOT NULL,
    "programme" VARCHAR(32) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "disabled_at" TIMESTAMPTZ(6),

    CONSTRAINT "referral_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "referral_attributions" (
    "id" UUID NOT NULL,
    "referral_code_id" UUID NOT NULL,
    "referee_user_id" UUID NOT NULL,
    "referee_organisation_id" UUID,
    "programme" VARCHAR(32) NOT NULL,
    "status" "ReferralAttributionStatus" NOT NULL DEFAULT 'PENDING',
    "attributed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "qualified_at" TIMESTAMPTZ(6),

    CONSTRAINT "referral_attributions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_audit_archive" (
    "id" UUID NOT NULL,
    "audit_entry_id" UUID NOT NULL,
    "user_id" UUID,
    "action" VARCHAR(64) NOT NULL,
    "ip_address" VARCHAR(64),
    "payload" JSONB NOT NULL DEFAULT '{}',
    "occurred_at" TIMESTAMPTZ(6) NOT NULL,
    "archived_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_audit_archive_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feature_flag_overrides" (
    "key" VARCHAR(64) NOT NULL,
    "value" JSONB NOT NULL,
    "allow_user_ids" JSONB,
    "allow_org_ids" JSONB,
    "reason" VARCHAR(300) NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "feature_flag_overrides_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "organisations" (
    "id" UUID NOT NULL,
    "display_name" VARCHAR(160) NOT NULL,
    "slug" VARCHAR(64) NOT NULL,
    "status" "OrganisationStatus" NOT NULL DEFAULT 'ACTIVE',
    "slug_locked_at" TIMESTAMPTZ(6),
    "website" VARCHAR(320),
    "logo_asset_id" UUID,
    "primary_category_id" UUID,
    "onboarding_profile" JSONB NOT NULL DEFAULT '{}',
    "admin_tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "attribution" JSONB NOT NULL DEFAULT '{}',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "organisations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organisation_slug_history" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "old_slug" VARCHAR(64) NOT NULL,
    "changed_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organisation_slug_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seller_profiles" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "legal_entity_type" "LegalEntityType" NOT NULL,
    "legal_name" VARCHAR(200),
    "trade_name" VARCHAR(200),
    "pan_enc" BYTEA,
    "pan_last4" VARCHAR(4),
    "pan_holder_type" CHAR(1),
    "pan_hash" VARCHAR(128),
    "gst_mode" "GstRegistrationMode",
    "gstin" VARCHAR(15),
    "gst_enrolment_id" VARCHAR(32),
    "gst_state_code" CHAR(2) NOT NULL,
    "cin_or_llpin" VARCHAR(32),
    "udyam_number" VARCHAR(32),
    "registered_address_id" UUID,
    "pickup_address_id" UUID,
    "return_address_id" UUID,
    "support_email" VARCHAR(320),
    "support_phone_e164" VARCHAR(20),
    "grievance_name" VARCHAR(160),
    "grievance_email" VARCHAR(320),
    "grievance_phone_e164" VARCHAR(20),
    "grievance_designation" VARCHAR(120),
    "authorised_signatory_name" VARCHAR(160),
    "authorised_signatory_designation" VARCHAR(120),
    "signatory_pan_enc" BYTEA,
    "verification_status" "SellerVerificationStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "submitted_at" TIMESTAMPTZ(6),
    "verified_at" TIMESTAMPTZ(6),
    "verified_by_id" UUID,
    "tier" "SellerTier" NOT NULL DEFAULT 'NEW',
    "max_live_batches" INTEGER NOT NULL DEFAULT 1,
    "max_batch_target_minor" BIGINT NOT NULL DEFAULT 15000000,
    "max_advance_bps_override" INTEGER,
    "risk_hold" BOOLEAN NOT NULL DEFAULT false,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "seller_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organisation_addresses" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "kind" "OrganisationAddressKind" NOT NULL,
    "line1" VARCHAR(200) NOT NULL,
    "line2" VARCHAR(200),
    "city" VARCHAR(80) NOT NULL,
    "district" VARCHAR(80),
    "state_code" CHAR(2) NOT NULL,
    "pincode" CHAR(6) NOT NULL,
    "verified_from" VARCHAR(16),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "organisation_addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kyc_checks" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "subject_type" VARCHAR(32) NOT NULL,
    "subject_id" UUID NOT NULL,
    "check_type" "KycCheckType" NOT NULL,
    "provider" VARCHAR(32) NOT NULL,
    "provider_ref" VARCHAR(128),
    "status" "KycCheckStatus" NOT NULL DEFAULT 'PENDING',
    "name_match_score" INTEGER,
    "result_summary" JSONB NOT NULL DEFAULT '{}',
    "request_hash" VARCHAR(128) NOT NULL,
    "performed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6),

    CONSTRAINT "kyc_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kyb_documents" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "doc_type" VARCHAR(64) NOT NULL,
    "asset_id" UUID NOT NULL,
    "status" "KybDocumentStatus" NOT NULL DEFAULT 'PENDING',
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "rejection_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kyb_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compliance_licences" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "licence_type" VARCHAR(32) NOT NULL,
    "number" VARCHAR(64) NOT NULL,
    "issued_to" VARCHAR(200) NOT NULL,
    "valid_from" TIMESTAMPTZ(6),
    "valid_until" TIMESTAMPTZ(6),
    "scope" JSONB NOT NULL DEFAULT '{}',
    "verification_status" "LicenceVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "document_asset_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "compliance_licences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payout_accounts" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "account_holder_name" VARCHAR(200) NOT NULL,
    "account_number_enc" BYTEA NOT NULL,
    "account_last4" VARCHAR(4) NOT NULL,
    "ifsc" CHAR(11) NOT NULL,
    "status" "PayoutAccountStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "verification_check_id" UUID,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "cooling_off_until" TIMESTAMPTZ(6),
    "verified_at" TIMESTAMPTZ(6),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "payout_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provider_linked_accounts" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "provider" VARCHAR(32) NOT NULL,
    "provider_account_id" VARCHAR(128) NOT NULL,
    "status" "LinkedAccountStatus" NOT NULL DEFAULT 'CREATED',
    "payout_account_id" UUID NOT NULL,
    "activated_at" TIMESTAMPTZ(6),
    "last_synced_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "provider_linked_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agreement_acceptances" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "organisation_id" UUID,
    "document_code" VARCHAR(64) NOT NULL,
    "document_version" VARCHAR(32) NOT NULL,
    "accepted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip_hash" VARCHAR(128) NOT NULL,
    "user_agent_hash" VARCHAR(128) NOT NULL,

    CONSTRAINT "agreement_acceptances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL,
    "parent_id" UUID,
    "slug" VARCHAR(80) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500),
    "status" "CategoryStatus" NOT NULL DEFAULT 'ACTIVE',
    "fulfilment_class" "FulfilmentClass",
    "preorder_enabled" BOOLEAN NOT NULL DEFAULT false,
    "compliance_schema_id" VARCHAR(64),
    "required_licence_types" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "config" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assets" (
    "id" UUID NOT NULL,
    "organisation_id" UUID,
    "uploaded_by_id" UUID NOT NULL,
    "purpose" "AssetPurpose" NOT NULL,
    "visibility" "AssetVisibility" NOT NULL DEFAULT 'PRIVATE',
    "storage_provider" VARCHAR(32) NOT NULL DEFAULT 'cloudflare_r2',
    "bucket" VARCHAR(128) NOT NULL,
    "storage_key" VARCHAR(512) NOT NULL,
    "mime_type" VARCHAR(128) NOT NULL,
    "size_bytes" BIGINT NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "width_px" INTEGER,
    "height_px" INTEGER,
    "duration_ms" INTEGER,
    "scan_status" "AssetScanStatus" NOT NULL DEFAULT 'PENDING',
    "moderation_status" "MediaModerationStatus" NOT NULL DEFAULT 'PENDING',
    "upload_completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "title" VARCHAR(80) NOT NULL,
    "brand_name" VARCHAR(120) NOT NULL,
    "short_description" VARCHAR(160) NOT NULL,
    "description" TEXT NOT NULL,
    "story" TEXT,
    "country_of_origin" CHAR(2) NOT NULL DEFAULT 'IN',
    "hsn_code" VARCHAR(8) NOT NULL,
    "gst_rate_bps" INTEGER NOT NULL,
    "manufacturer_name" VARCHAR(200) NOT NULL,
    "manufacturer_address" VARCHAR(500) NOT NULL,
    "packer_name" VARCHAR(200),
    "packer_address" VARCHAR(500),
    "compliance_schema_id" VARCHAR(64),
    "compliance_schema_version" INTEGER,
    "compliance_attributes" JSONB NOT NULL DEFAULT '{}',
    "claims" JSONB NOT NULL DEFAULT '[]',
    "status" "ProductStatus" NOT NULL DEFAULT 'DRAFT',
    "approved_revision" INTEGER NOT NULL DEFAULT 0,
    "current_revision" INTEGER NOT NULL DEFAULT 1,
    "needs_compliance_update" BOOLEAN NOT NULL DEFAULT false,
    "submitted_at" TIMESTAMPTZ(6),
    "approved_at" TIMESTAMPTZ(6),
    "archived_at" TIMESTAMPTZ(6),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_variants" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "sku" VARCHAR(64) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "net_quantity_value" INTEGER NOT NULL,
    "net_quantity_unit" VARCHAR(8) NOT NULL,
    "mrp_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "shipping_weight_grams" INTEGER NOT NULL,
    "length_mm" INTEGER NOT NULL,
    "width_mm" INTEGER NOT NULL,
    "height_mm" INTEGER NOT NULL,
    "status" "ProductVariantStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "product_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_media" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "variant_id" UUID,
    "asset_id" UUID NOT NULL,
    "role" "MediaRole" NOT NULL,
    "alt_text" VARCHAR(240) NOT NULL,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "is_render" BOOLEAN NOT NULL DEFAULT false,
    "moderation_status" "MediaModerationStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "product_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "batches" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "public_code" VARCHAR(16) NOT NULL,
    "status" "BatchStatus" NOT NULL DEFAULT 'DRAFT',
    "current_terms_version_id" UUID,
    "payment_mode" "BatchPaymentMode" NOT NULL DEFAULT 'HELD_UPFRONT',
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "max_units" INTEGER,
    "reserved_units" INTEGER NOT NULL DEFAULT 0,
    "committed_units" INTEGER NOT NULL DEFAULT 0,
    "committed_capital_minor" BIGINT NOT NULL DEFAULT 0,
    "confirmed_preorder_count" INTEGER NOT NULL DEFAULT 0,
    "reserved_capital_minor" BIGINT NOT NULL DEFAULT 0,
    "payment_window_ends_at" TIMESTAMPTZ(6),
    "threshold_reached_at" TIMESTAMPTZ(6),
    "close_requested_at" TIMESTAMPTZ(6),
    "scheduled_close_at" TIMESTAMPTZ(6),
    "published_at" TIMESTAMPTZ(6),
    "opened_at" TIMESTAMPTZ(6),
    "closed_at" TIMESTAMPTZ(6),
    "funded_at" TIMESTAMPTZ(6),
    "failed_at" TIMESTAMPTZ(6),
    "production_started_at" TIMESTAMPTZ(6),
    "dispatch_started_at" TIMESTAMPTZ(6),
    "dispatched_at" TIMESTAMPTZ(6),
    "delivered_at" TIMESTAMPTZ(6),
    "settled_at" TIMESTAMPTZ(6),
    "cancelled_at" TIMESTAMPTZ(6),
    "cancel_reason" VARCHAR(500),
    "cancelled_by_id" UUID,
    "risk_hold" BOOLEAN NOT NULL DEFAULT false,
    "progress_public_at" TIMESTAMPTZ(6),
    "featured_until" TIMESTAMPTZ(6),
    "is_sponsored" BOOLEAN NOT NULL DEFAULT false,
    "admin_tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "batch_terms_versions" (
    "id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "major" INTEGER NOT NULL,
    "minor" INTEGER NOT NULL,
    "status" "TermsVersionStatus" NOT NULL DEFAULT 'DRAFT',
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "target_capital_minor" BIGINT NOT NULL,
    "moq_units" INTEGER NOT NULL,
    "max_units" INTEGER NOT NULL,
    "max_units_per_buyer" INTEGER NOT NULL,
    "opens_at" TIMESTAMPTZ(6) NOT NULL,
    "cutoff_at" TIMESTAMPTZ(6) NOT NULL,
    "est_production_start_at" TIMESTAMPTZ(6) NOT NULL,
    "est_dispatch_from" TIMESTAMPTZ(6) NOT NULL,
    "est_dispatch_by" TIMESTAMPTZ(6) NOT NULL,
    "dispatch_deadline_at" TIMESTAMPTZ(6) NOT NULL,
    "refund_policy_code" VARCHAR(64) NOT NULL,
    "return_policy_code" VARCHAR(64) NOT NULL,
    "return_window_days" INTEGER NOT NULL DEFAULT 7,
    "advance_bps" INTEGER NOT NULL DEFAULT 0,
    "dispatch_bps" INTEGER NOT NULL,
    "holdback_bps" INTEGER NOT NULL DEFAULT 1000,
    "advance_requires_po" BOOLEAN NOT NULL DEFAULT true,
    "buyer_protection_cap_minor" BIGINT NOT NULL DEFAULT 500000,
    "max_preorder_total_minor" BIGINT,
    "platform_fee_book_id" UUID NOT NULL,
    "platform_fee_book_version" INTEGER NOT NULL,
    "commission_bps" INTEGER NOT NULL,
    "buyer_terms_doc_version" VARCHAR(32) NOT NULL,
    "snapshot" JSONB NOT NULL DEFAULT '{}',
    "checksum_sha256" CHAR(64),
    "published_at" TIMESTAMPTZ(6),
    "published_by_id" UUID,
    "superseded_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "batch_terms_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "batch_tiers" (
    "id" UUID NOT NULL,
    "terms_version_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "units_per_item" INTEGER NOT NULL,
    "price_minor" BIGINT NOT NULL,
    "mrp_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "max_qty_per_buyer" INTEGER NOT NULL,
    "max_items" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "batch_tiers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "batch_delivery_zones" (
    "id" UUID NOT NULL,
    "terms_version_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "rule" JSONB NOT NULL,
    "delivery_fee_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "est_transit_days" INTEGER NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "batch_delivery_zones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "batch_amendments" (
    "id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "type" "AmendmentType" NOT NULL,
    "from_value" JSONB NOT NULL,
    "to_value" JSONB NOT NULL,
    "reason" VARCHAR(1000) NOT NULL,
    "evidence_asset_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "buyer_response_due_at" TIMESTAMPTZ(6),
    "default_outcome" "AmendmentOutcome",
    "applied_at" TIMESTAMPTZ(6),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "batch_amendments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "batch_amendment_responses" (
    "id" UUID NOT NULL,
    "amendment_id" UUID NOT NULL,
    "preorder_id" UUID NOT NULL,
    "buyer_user_id" UUID NOT NULL,
    "outcome" "AmendmentOutcome" NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "responded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "batch_amendment_responses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "batch_updates" (
    "id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "body" TEXT NOT NULL,
    "media_asset_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "visibility" VARCHAR(16) NOT NULL DEFAULT 'BUYERS',
    "posted_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "batch_updates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "external_payments" (
    "id" UUID NOT NULL,
    "preorder_id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "method" VARCHAR(32) NOT NULL,
    "provider_ref" VARCHAR(128) NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "paid_at" TIMESTAMPTZ(6) NOT NULL,
    "recorded_by_id" UUID NOT NULL,
    "evidence_asset_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "external_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refund_obligations" (
    "id" UUID NOT NULL,
    "preorder_id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "due_start_by" TIMESTAMPTZ(6) NOT NULL,
    "due_complete_by" TIMESTAMPTZ(6) NOT NULL,
    "status" "RefundObligationStatus" NOT NULL DEFAULT 'PENDING',
    "proof_asset_id" UUID,
    "escalated_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "refund_obligations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "batch_interests" (
    "id" UUID NOT NULL,
    "batch_id" UUID,
    "product_id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "user_id" UUID,
    "contact_ref" VARCHAR(128),
    "channel" VARCHAR(16) NOT NULL,
    "consent_record_id" UUID NOT NULL,
    "notified_at" TIMESTAMPTZ(6),
    "converted_preorder_id" UUID,
    "cancelled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "batch_interests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pincode_directory" (
    "pincode" CHAR(6) NOT NULL,
    "district" VARCHAR(80) NOT NULL,
    "state_code" CHAR(2) NOT NULL,
    "delivery_status" VARCHAR(16) NOT NULL DEFAULT 'DELIVERY',

    CONSTRAINT "pincode_directory_pkey" PRIMARY KEY ("pincode")
);

-- CreateTable
CREATE TABLE "addresses" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "label" VARCHAR(40),
    "name" VARCHAR(160) NOT NULL,
    "phone_e164" VARCHAR(20) NOT NULL,
    "line1" VARCHAR(200) NOT NULL,
    "line2" VARCHAR(200),
    "landmark" VARCHAR(120),
    "city" VARCHAR(80) NOT NULL,
    "district" VARCHAR(80),
    "state_code" CHAR(2) NOT NULL,
    "pincode" CHAR(6) NOT NULL,
    "normalised_hash" VARCHAR(128) NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "preorders" (
    "id" UUID NOT NULL,
    "number" VARCHAR(32) NOT NULL,
    "batch_id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "terms_version_id" UUID NOT NULL,
    "terms_checksum_sha256" CHAR(64) NOT NULL,
    "buyer_user_id" UUID NOT NULL,
    "address_id" UUID,
    "shipping_address_snapshot" JSONB NOT NULL,
    "delivery_zone_code" VARCHAR(32) NOT NULL,
    "buyer_state_code" CHAR(2) NOT NULL,
    "status" "PreorderStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "items_subtotal_minor" BIGINT NOT NULL,
    "delivery_fee_minor" BIGINT NOT NULL,
    "total_minor" BIGINT NOT NULL,
    "units" INTEGER NOT NULL,
    "paid_minor" BIGINT NOT NULL DEFAULT 0,
    "refunded_minor" BIGINT NOT NULL DEFAULT 0,
    "reservation_expires_at" TIMESTAMPTZ(6),
    "confirmed_at" TIMESTAMPTZ(6),
    "locked_at" TIMESTAMPTZ(6),
    "completed_at" TIMESTAMPTZ(6),
    "cancelled_at" TIMESTAMPTZ(6),
    "cancel_reason" VARCHAR(500),
    "risk_status" "PreorderRiskStatus" NOT NULL DEFAULT 'CLEAR',
    "attribution" JSONB NOT NULL DEFAULT '{}',
    "public_display_consent" BOOLEAN NOT NULL DEFAULT false,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "preorders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "preorder_items" (
    "id" UUID NOT NULL,
    "preorder_id" UUID NOT NULL,
    "tier_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "units_per_item" INTEGER NOT NULL,
    "unit_price_minor" BIGINT NOT NULL,
    "line_total_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "hsn_code" VARCHAR(8) NOT NULL,
    "gst_rate_bps" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "preorder_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "purpose" "PaymentPurpose" NOT NULL,
    "organisation_id" UUID NOT NULL,
    "preorder_id" UUID,
    "platform_charge_id" UUID,
    "provider" VARCHAR(32) NOT NULL,
    "provider_order_id" VARCHAR(128) NOT NULL,
    "provider_payment_id" VARCHAR(128),
    "method" VARCHAR(32),
    "instrument_fingerprint" VARCHAR(128),
    "amount_minor" BIGINT NOT NULL,
    "refunded_minor" BIGINT NOT NULL DEFAULT 0,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "status" "PaymentStatus" NOT NULL DEFAULT 'CREATED',
    "authorized_at" TIMESTAMPTZ(6),
    "captured_at" TIMESTAMPTZ(6),
    "failed_at" TIMESTAMPTZ(6),
    "failure_code" VARCHAR(64),
    "provider_fee_minor" BIGINT,
    "provider_tax_minor" BIGINT,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provider_transfers" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "linked_account_id" UUID NOT NULL,
    "provider_transfer_id" VARCHAR(128) NOT NULL,
    "kind" "TransferKind" NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "reversed_minor" BIGINT NOT NULL DEFAULT 0,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "on_hold" BOOLEAN NOT NULL DEFAULT true,
    "on_hold_until" TIMESTAMPTZ(6),
    "status" "TransferStatus" NOT NULL DEFAULT 'CREATED',
    "settlement_id" VARCHAR(128),
    "released_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "provider_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "preorder_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "reason" "RefundReason" NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'PENDING',
    "provider_refund_id" VARCHAR(128),
    "speed" VARCHAR(16) NOT NULL DEFAULT 'normal',
    "arn" VARCHAR(64),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" VARCHAR(1000),
    "manual_payout_ref" VARCHAR(128),
    "initiated_by" VARCHAR(64) NOT NULL,
    "approved_by_id" UUID,
    "initiated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMPTZ(6),
    "idempotency_key" VARCHAR(128) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seller_fee_credits" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "source" "SellerFeeCreditSource" NOT NULL,
    "gmv_cap_minor" BIGINT NOT NULL,
    "gmv_used_minor" BIGINT NOT NULL DEFAULT 0,
    "commission_bps_override" INTEGER NOT NULL DEFAULT 0,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "valid_until" TIMESTAMPTZ(6),
    "reference_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "seller_fee_credits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_charges" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "batch_id" UUID,
    "code" VARCHAR(64) NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "gst_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "status" "PlatformChargeStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "platform_charges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payouts" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "type" "PayoutType" NOT NULL,
    "payout_account_id" UUID,
    "linked_account_id" UUID,
    "evidence_asset_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "supplier_name" VARCHAR(200),
    "supplier_gstin" VARCHAR(15),
    "supplier_po_amount_minor" BIGINT,
    "spend_proof_asset_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "spend_proof_due_at" TIMESTAMPTZ(6),
    "spend_proof_received_at" TIMESTAMPTZ(6),
    "gross_minor" BIGINT NOT NULL,
    "commission_minor" BIGINT NOT NULL DEFAULT 0,
    "gst_on_commission_minor" BIGINT NOT NULL DEFAULT 0,
    "tcs_minor" BIGINT NOT NULL DEFAULT 0,
    "tds_minor" BIGINT NOT NULL DEFAULT 0,
    "adjustments_minor" BIGINT NOT NULL DEFAULT 0,
    "net_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "status" "PayoutStatus" NOT NULL DEFAULT 'SCHEDULED',
    "requested_by_id" UUID,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "released_at" TIMESTAMPTZ(6),
    "failure_reason" VARCHAR(500),
    "idempotency_key" VARCHAR(128) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "payouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_journals" (
    "id" UUID NOT NULL,
    "batch_id" UUID,
    "organisation_id" UUID,
    "type" "LedgerJournalType" NOT NULL,
    "reference_type" VARCHAR(64) NOT NULL,
    "reference_id" UUID NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "idempotency_key" VARCHAR(128) NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL,
    "memo" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_journals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_entries" (
    "id" UUID NOT NULL,
    "journal_id" UUID NOT NULL,
    "account" "LedgerAccount" NOT NULL,
    "batch_id" UUID,
    "preorder_id" UUID,
    "organisation_id" UUID,
    "amount_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seller_invoices" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "preorder_id" UUID NOT NULL,
    "series" VARCHAR(32) NOT NULL,
    "number" VARCHAR(32) NOT NULL,
    "kind" "InvoiceKind" NOT NULL,
    "taxable_minor" BIGINT NOT NULL,
    "cgst_minor" BIGINT NOT NULL DEFAULT 0,
    "sgst_minor" BIGINT NOT NULL DEFAULT 0,
    "igst_minor" BIGINT NOT NULL DEFAULT 0,
    "total_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "place_of_supply_state" CHAR(2) NOT NULL,
    "issued_at" TIMESTAMPTZ(6) NOT NULL,
    "pdf_asset_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seller_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_invoices" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "batch_id" UUID,
    "number" VARCHAR(32) NOT NULL,
    "taxable_minor" BIGINT NOT NULL,
    "gst_minor" BIGINT NOT NULL,
    "total_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "issued_at" TIMESTAMPTZ(6) NOT NULL,
    "pdf_asset_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_withholdings" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "period" CHAR(7) NOT NULL,
    "kind" "TaxWithholdingKind" NOT NULL,
    "base_minor" BIGINT NOT NULL,
    "rate_bps" INTEGER NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "filed_ref" VARCHAR(64),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tax_withholdings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dispatch_manifests" (
    "id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "status" "ManifestStatus" NOT NULL DEFAULT 'DRAFT',
    "zone_summary" JSONB NOT NULL DEFAULT '{}',
    "locked_at" TIMESTAMPTZ(6),
    "locked_by_id" UUID,
    "export_asset_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "dispatch_manifests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipments" (
    "id" UUID NOT NULL,
    "manifest_id" UUID NOT NULL,
    "preorder_id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "carrier" VARCHAR(64) NOT NULL,
    "awb" VARCHAR(64),
    "tracking_url" VARCHAR(500),
    "aggregator" "ShipmentAggregator" NOT NULL DEFAULT 'MANUAL',
    "status" "ShipmentStatus" NOT NULL DEFAULT 'PENDING',
    "handed_over_at" TIMESTAMPTZ(6),
    "delivered_at" TIMESTAMPTZ(6),
    "pod_asset_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "shipments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipment_events" (
    "id" UUID NOT NULL,
    "shipment_id" UUID NOT NULL,
    "status" VARCHAR(32) NOT NULL,
    "raw_status" VARCHAR(128) NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL,
    "source" VARCHAR(32) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shipment_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "risk_signals" (
    "id" UUID NOT NULL,
    "subject_type" VARCHAR(32) NOT NULL,
    "subject_id" UUID NOT NULL,
    "batch_id" UUID,
    "code" "RiskSignalCode" NOT NULL,
    "score" INTEGER NOT NULL DEFAULT 0,
    "details" JSONB NOT NULL DEFAULT '{}',
    "resolved_at" TIMESTAMPTZ(6),
    "resolution" VARCHAR(32),
    "resolved_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "risk_signals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grievances" (
    "id" UUID NOT NULL,
    "ticket_number" VARCHAR(32) NOT NULL,
    "preorder_id" UUID,
    "batch_id" UUID,
    "organisation_id" UUID,
    "raised_by_user_id" UUID NOT NULL,
    "category" "GrievanceCategory" NOT NULL,
    "description" TEXT NOT NULL,
    "status" "GrievanceStatus" NOT NULL DEFAULT 'OPEN',
    "acknowledge_by" TIMESTAMPTZ(6) NOT NULL,
    "resolve_by" TIMESTAMPTZ(6) NOT NULL,
    "acknowledged_at" TIMESTAMPTZ(6),
    "resolved_at" TIMESTAMPTZ(6),
    "resolution" TEXT,
    "refund_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "grievances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grievance_responses" (
    "id" UUID NOT NULL,
    "grievance_id" UUID NOT NULL,
    "author_user_id" UUID NOT NULL,
    "author_role" VARCHAR(16) NOT NULL,
    "body" TEXT NOT NULL,
    "evidence_asset_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "grievance_responses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chargebacks" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "preorder_id" UUID,
    "organisation_id" UUID NOT NULL,
    "provider_dispute_id" VARCHAR(128) NOT NULL,
    "reason_code" VARCHAR(64) NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "status" "ChargebackStatus" NOT NULL DEFAULT 'OPEN',
    "respond_by" TIMESTAMPTZ(6) NOT NULL,
    "evidence_asset_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "resolved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "chargebacks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reviews" (
    "id" UUID NOT NULL,
    "preorder_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "buyer_user_id" UUID NOT NULL,
    "rating" INTEGER NOT NULL,
    "body" TEXT,
    "media_asset_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "publish_consent" BOOLEAN NOT NULL DEFAULT false,
    "moderation_status" "ReviewModerationStatus" NOT NULL DEFAULT 'PENDING',
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "price_books" (
    "id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "country_code" CHAR(2) NOT NULL DEFAULT 'IN',
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "version" INTEGER NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'DRAFT',
    "effective_from" TIMESTAMPTZ(6) NOT NULL,
    "effective_to" TIMESTAMPTZ(6),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "price_books_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "price_book_items" (
    "id" UUID NOT NULL,
    "price_book_id" UUID NOT NULL,
    "item_code" VARCHAR(64) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" VARCHAR(500),
    "billing_unit" VARCHAR(32) NOT NULL,
    "unit_price_minor" BIGINT NOT NULL DEFAULT 0,
    "rate_bps" INTEGER,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "tax_code" VARCHAR(32),
    "rules" JSONB NOT NULL DEFAULT '{}',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "price_book_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_events" (
    "id" UUID NOT NULL,
    "provider" VARCHAR(32) NOT NULL,
    "provider_event_id" VARCHAR(128) NOT NULL,
    "event_type" VARCHAR(64) NOT NULL,
    "payload_hash" VARCHAR(128) NOT NULL,
    "payload_encrypted" BYTEA,
    "signature_valid" BOOLEAN NOT NULL,
    "status" VARCHAR(32) NOT NULL DEFAULT 'RECEIVED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" VARCHAR(1000),
    "subject_type" VARCHAR(32),
    "subject_id" UUID,
    "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMPTZ(6),

    CONSTRAINT "payment_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "moderation_cases" (
    "id" UUID NOT NULL,
    "subject_type" "ModerationSubjectType" NOT NULL,
    "subject_id" UUID NOT NULL,
    "subject_version" INTEGER,
    "organisation_id" UUID,
    "policy_code" VARCHAR(64) NOT NULL,
    "status" "ModerationStatus" NOT NULL DEFAULT 'OPEN',
    "priority" INTEGER NOT NULL DEFAULT 0,
    "sla_due_at" TIMESTAMPTZ(6),
    "assigned_to_id" UUID,
    "decision" "ModerationDecision",
    "checklist" JSONB NOT NULL DEFAULT '{}',
    "seller_visible_notes" TEXT,
    "internal_notes_restricted" TEXT,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "closed_at" TIMESTAMPTZ(6),

    CONSTRAINT "moderation_cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actor_id" UUID,
    "actor_type" VARCHAR(16) NOT NULL DEFAULT 'USER',
    "organisation_id" UUID,
    "action" VARCHAR(128) NOT NULL,
    "resource_type" VARCHAR(64) NOT NULL,
    "resource_id" VARCHAR(128) NOT NULL,
    "request_id" VARCHAR(128) NOT NULL,
    "reason" VARCHAR(500),
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbox_events" (
    "id" UUID NOT NULL,
    "aggregate_type" VARCHAR(64) NOT NULL,
    "aggregate_id" UUID NOT NULL,
    "event_type" VARCHAR(128) NOT NULL,
    "payload" JSONB NOT NULL,
    "trace_id" VARCHAR(128),
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "published_at" TIMESTAMPTZ(6),
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,

    CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_records" (
    "id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "operation" VARCHAR(128) NOT NULL,
    "key" VARCHAR(128) NOT NULL,
    "request_hash" VARCHAR(128) NOT NULL,
    "status_code" INTEGER NOT NULL,
    "response_body" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "idempotency_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_normalized_key" ON "users"("email_normalized");

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_e164_key" ON "users"("phone_e164");

-- CreateIndex
CREATE INDEX "users_status_idx" ON "users"("status");

-- CreateIndex
CREATE UNIQUE INDEX "users_auth_provider_auth_subject_id_key" ON "users"("auth_provider", "auth_subject_id");

-- CreateIndex
CREATE INDEX "user_identities_user_id_idx" ON "user_identities"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_identities_provider_provider_subject_id_key" ON "user_identities"("provider", "provider_subject_id");

-- CreateIndex
CREATE INDEX "platform_role_assignments_user_id_idx" ON "platform_role_assignments"("user_id");

-- CreateIndex
CREATE INDEX "memberships_user_id_status_idx" ON "memberships"("user_id", "status");

-- CreateIndex
CREATE INDEX "memberships_organisation_id_role_status_idx" ON "memberships"("organisation_id", "role", "status");

-- CreateIndex
CREATE UNIQUE INDEX "memberships_organisation_id_user_id_key" ON "memberships"("organisation_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_token_hash_key" ON "invitations"("token_hash");

-- CreateIndex
CREATE INDEX "invitations_organisation_id_expires_at_idx" ON "invitations"("organisation_id", "expires_at");

-- CreateIndex
CREATE INDEX "consent_records_subject_type_subject_id_purpose_channel_cre_idx" ON "consent_records"("subject_type", "subject_id", "purpose", "channel", "created_at" DESC);

-- CreateIndex
CREATE INDEX "consent_records_user_id_idx" ON "consent_records"("user_id");

-- CreateIndex
CREATE INDEX "suppression_records_contact_hash_channel_idx" ON "suppression_records"("contact_hash", "channel");

-- CreateIndex
CREATE INDEX "data_principal_requests_status_due_by_idx" ON "data_principal_requests"("status", "due_by");

-- CreateIndex
CREATE INDEX "waitlist_entries_status_score_idx" ON "waitlist_entries"("status", "score" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "waitlist_entries_role_email_normalized_key" ON "waitlist_entries"("role", "email_normalized");

-- CreateIndex
CREATE UNIQUE INDEX "waitlist_entries_role_phone_e164_key" ON "waitlist_entries"("role", "phone_e164");

-- CreateIndex
CREATE UNIQUE INDEX "invite_codes_code_key" ON "invite_codes"("code");

-- CreateIndex
CREATE UNIQUE INDEX "referral_codes_code_key" ON "referral_codes"("code");

-- CreateIndex
CREATE UNIQUE INDEX "referral_codes_owner_type_owner_id_programme_key" ON "referral_codes"("owner_type", "owner_id", "programme");

-- CreateIndex
CREATE UNIQUE INDEX "referral_attributions_programme_referee_user_id_key" ON "referral_attributions"("programme", "referee_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "auth_audit_archive_audit_entry_id_key" ON "auth_audit_archive"("audit_entry_id");

-- CreateIndex
CREATE INDEX "auth_audit_archive_occurred_at_idx" ON "auth_audit_archive"("occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "organisations_slug_key" ON "organisations"("slug");

-- CreateIndex
CREATE INDEX "organisations_created_by_id_idx" ON "organisations"("created_by_id");

-- CreateIndex
CREATE INDEX "organisations_status_idx" ON "organisations"("status");

-- CreateIndex
CREATE UNIQUE INDEX "organisation_slug_history_old_slug_key" ON "organisation_slug_history"("old_slug");

-- CreateIndex
CREATE UNIQUE INDEX "seller_profiles_organisation_id_key" ON "seller_profiles"("organisation_id");

-- CreateIndex
CREATE UNIQUE INDEX "seller_profiles_pan_hash_key" ON "seller_profiles"("pan_hash");

-- CreateIndex
CREATE UNIQUE INDEX "seller_profiles_gstin_key" ON "seller_profiles"("gstin");

-- CreateIndex
CREATE INDEX "seller_profiles_verification_status_idx" ON "seller_profiles"("verification_status");

-- CreateIndex
CREATE INDEX "organisation_addresses_organisation_id_kind_idx" ON "organisation_addresses"("organisation_id", "kind");

-- CreateIndex
CREATE INDEX "kyc_checks_organisation_id_check_type_performed_at_idx" ON "kyc_checks"("organisation_id", "check_type", "performed_at" DESC);

-- CreateIndex
CREATE INDEX "kyb_documents_organisation_id_status_idx" ON "kyb_documents"("organisation_id", "status");

-- CreateIndex
CREATE INDEX "compliance_licences_organisation_id_idx" ON "compliance_licences"("organisation_id");

-- CreateIndex
CREATE UNIQUE INDEX "compliance_licences_licence_type_number_key" ON "compliance_licences"("licence_type", "number");

-- CreateIndex
CREATE INDEX "payout_accounts_organisation_id_status_idx" ON "payout_accounts"("organisation_id", "status");

-- CreateIndex
CREATE INDEX "provider_linked_accounts_organisation_id_status_idx" ON "provider_linked_accounts"("organisation_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "provider_linked_accounts_provider_provider_account_id_key" ON "provider_linked_accounts"("provider", "provider_account_id");

-- CreateIndex
CREATE INDEX "agreement_acceptances_organisation_id_document_code_idx" ON "agreement_acceptances"("organisation_id", "document_code");

-- CreateIndex
CREATE INDEX "agreement_acceptances_user_id_idx" ON "agreement_acceptances"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "categories_slug_key" ON "categories"("slug");

-- CreateIndex
CREATE INDEX "categories_parent_id_idx" ON "categories"("parent_id");

-- CreateIndex
CREATE INDEX "categories_status_idx" ON "categories"("status");

-- CreateIndex
CREATE UNIQUE INDEX "assets_storage_key_key" ON "assets"("storage_key");

-- CreateIndex
CREATE INDEX "assets_organisation_id_created_at_idx" ON "assets"("organisation_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "assets_uploaded_by_id_idx" ON "assets"("uploaded_by_id");

-- CreateIndex
CREATE INDEX "products_organisation_id_status_idx" ON "products"("organisation_id", "status");

-- CreateIndex
CREATE INDEX "products_category_id_status_idx" ON "products"("category_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "products_organisation_id_slug_key" ON "products"("organisation_id", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "products_id_organisation_id_key" ON "products"("id", "organisation_id");

-- CreateIndex
CREATE INDEX "product_variants_product_id_idx" ON "product_variants"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_variants_organisation_id_sku_key" ON "product_variants"("organisation_id", "sku");

-- CreateIndex
CREATE UNIQUE INDEX "product_variants_id_organisation_id_key" ON "product_variants"("id", "organisation_id");

-- CreateIndex
CREATE INDEX "product_media_product_id_role_display_order_idx" ON "product_media"("product_id", "role", "display_order");

-- CreateIndex
CREATE UNIQUE INDEX "batches_public_code_key" ON "batches"("public_code");

-- CreateIndex
CREATE UNIQUE INDEX "batches_current_terms_version_id_key" ON "batches"("current_terms_version_id");

-- CreateIndex
CREATE INDEX "batches_status_organisation_id_idx" ON "batches"("status", "organisation_id");

-- CreateIndex
CREATE UNIQUE INDEX "batches_product_id_number_key" ON "batches"("product_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "batches_id_organisation_id_key" ON "batches"("id", "organisation_id");

-- CreateIndex
CREATE INDEX "batch_terms_versions_batch_id_status_idx" ON "batch_terms_versions"("batch_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "batch_terms_versions_batch_id_major_minor_key" ON "batch_terms_versions"("batch_id", "major", "minor");

-- CreateIndex
CREATE UNIQUE INDEX "batch_terms_versions_id_batch_id_organisation_id_key" ON "batch_terms_versions"("id", "batch_id", "organisation_id");

-- CreateIndex
CREATE INDEX "batch_tiers_batch_id_idx" ON "batch_tiers"("batch_id");

-- CreateIndex
CREATE UNIQUE INDEX "batch_tiers_terms_version_id_code_key" ON "batch_tiers"("terms_version_id", "code");

-- CreateIndex
CREATE INDEX "batch_delivery_zones_batch_id_idx" ON "batch_delivery_zones"("batch_id");

-- CreateIndex
CREATE UNIQUE INDEX "batch_delivery_zones_terms_version_id_code_key" ON "batch_delivery_zones"("terms_version_id", "code");

-- CreateIndex
CREATE INDEX "batch_amendments_batch_id_created_at_idx" ON "batch_amendments"("batch_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "batch_amendment_responses_amendment_id_preorder_id_key" ON "batch_amendment_responses"("amendment_id", "preorder_id");

-- CreateIndex
CREATE INDEX "batch_updates_batch_id_created_at_idx" ON "batch_updates"("batch_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "external_payments_preorder_id_key" ON "external_payments"("preorder_id");

-- CreateIndex
CREATE INDEX "refund_obligations_status_due_complete_by_idx" ON "refund_obligations"("status", "due_complete_by");

-- CreateIndex
CREATE INDEX "batch_interests_product_id_idx" ON "batch_interests"("product_id");

-- CreateIndex
CREATE INDEX "batch_interests_batch_id_idx" ON "batch_interests"("batch_id");

-- CreateIndex
CREATE INDEX "pincode_directory_state_code_idx" ON "pincode_directory"("state_code");

-- CreateIndex
CREATE INDEX "addresses_user_id_idx" ON "addresses"("user_id");

-- CreateIndex
CREATE INDEX "addresses_normalised_hash_idx" ON "addresses"("normalised_hash");

-- CreateIndex
CREATE UNIQUE INDEX "preorders_number_key" ON "preorders"("number");

-- CreateIndex
CREATE UNIQUE INDEX "preorders_idempotency_key_key" ON "preorders"("idempotency_key");

-- CreateIndex
CREATE INDEX "preorders_batch_id_status_idx" ON "preorders"("batch_id", "status");

-- CreateIndex
CREATE INDEX "preorders_buyer_user_id_created_at_idx" ON "preorders"("buyer_user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "preorders_organisation_id_status_idx" ON "preorders"("organisation_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "preorders_id_organisation_id_key" ON "preorders"("id", "organisation_id");

-- CreateIndex
CREATE INDEX "preorder_items_preorder_id_idx" ON "preorder_items"("preorder_id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_idempotency_key_key" ON "payments"("idempotency_key");

-- CreateIndex
CREATE INDEX "payments_provider_provider_order_id_idx" ON "payments"("provider", "provider_order_id");

-- CreateIndex
CREATE INDEX "payments_preorder_id_idx" ON "payments"("preorder_id");

-- CreateIndex
CREATE INDEX "payments_instrument_fingerprint_idx" ON "payments"("instrument_fingerprint");

-- CreateIndex
CREATE UNIQUE INDEX "payments_provider_provider_payment_id_key" ON "payments"("provider", "provider_payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "provider_transfers_provider_transfer_id_key" ON "provider_transfers"("provider_transfer_id");

-- CreateIndex
CREATE INDEX "provider_transfers_payment_id_idx" ON "provider_transfers"("payment_id");

-- CreateIndex
CREATE INDEX "provider_transfers_batch_id_kind_status_idx" ON "provider_transfers"("batch_id", "kind", "status");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_provider_refund_id_key" ON "refunds"("provider_refund_id");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_idempotency_key_key" ON "refunds"("idempotency_key");

-- CreateIndex
CREATE INDEX "refunds_status_initiated_at_idx" ON "refunds"("status", "initiated_at");

-- CreateIndex
CREATE INDEX "refunds_batch_id_status_idx" ON "refunds"("batch_id", "status");

-- CreateIndex
CREATE INDEX "seller_fee_credits_organisation_id_idx" ON "seller_fee_credits"("organisation_id");

-- CreateIndex
CREATE INDEX "platform_charges_organisation_id_idx" ON "platform_charges"("organisation_id");

-- CreateIndex
CREATE UNIQUE INDEX "payouts_idempotency_key_key" ON "payouts"("idempotency_key");

-- CreateIndex
CREATE INDEX "payouts_batch_id_type_status_idx" ON "payouts"("batch_id", "type", "status");

-- CreateIndex
CREATE INDEX "payouts_status_idx" ON "payouts"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_journals_idempotency_key_key" ON "ledger_journals"("idempotency_key");

-- CreateIndex
CREATE INDEX "ledger_journals_batch_id_occurred_at_idx" ON "ledger_journals"("batch_id", "occurred_at");

-- CreateIndex
CREATE INDEX "ledger_journals_reference_type_reference_id_idx" ON "ledger_journals"("reference_type", "reference_id");

-- CreateIndex
CREATE INDEX "ledger_entries_journal_id_idx" ON "ledger_entries"("journal_id");

-- CreateIndex
CREATE INDEX "ledger_entries_batch_id_account_idx" ON "ledger_entries"("batch_id", "account");

-- CreateIndex
CREATE INDEX "ledger_entries_preorder_id_idx" ON "ledger_entries"("preorder_id");

-- CreateIndex
CREATE INDEX "seller_invoices_preorder_id_kind_idx" ON "seller_invoices"("preorder_id", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "seller_invoices_organisation_id_series_number_key" ON "seller_invoices"("organisation_id", "series", "number");

-- CreateIndex
CREATE UNIQUE INDEX "platform_invoices_number_key" ON "platform_invoices"("number");

-- CreateIndex
CREATE INDEX "platform_invoices_organisation_id_issued_at_idx" ON "platform_invoices"("organisation_id", "issued_at");

-- CreateIndex
CREATE UNIQUE INDEX "tax_withholdings_organisation_id_period_kind_key" ON "tax_withholdings"("organisation_id", "period", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "dispatch_manifests_batch_id_key" ON "dispatch_manifests"("batch_id");

-- CreateIndex
CREATE UNIQUE INDEX "shipments_preorder_id_key" ON "shipments"("preorder_id");

-- CreateIndex
CREATE INDEX "shipments_manifest_id_status_idx" ON "shipments"("manifest_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "shipments_carrier_awb_key" ON "shipments"("carrier", "awb");

-- CreateIndex
CREATE INDEX "shipment_events_shipment_id_occurred_at_idx" ON "shipment_events"("shipment_id", "occurred_at");

-- CreateIndex
CREATE INDEX "risk_signals_batch_id_code_resolved_at_idx" ON "risk_signals"("batch_id", "code", "resolved_at");

-- CreateIndex
CREATE INDEX "risk_signals_subject_type_subject_id_idx" ON "risk_signals"("subject_type", "subject_id");

-- CreateIndex
CREATE UNIQUE INDEX "grievances_ticket_number_key" ON "grievances"("ticket_number");

-- CreateIndex
CREATE INDEX "grievances_status_acknowledge_by_idx" ON "grievances"("status", "acknowledge_by");

-- CreateIndex
CREATE INDEX "grievances_organisation_id_status_idx" ON "grievances"("organisation_id", "status");

-- CreateIndex
CREATE INDEX "grievance_responses_grievance_id_created_at_idx" ON "grievance_responses"("grievance_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "chargebacks_provider_dispute_id_key" ON "chargebacks"("provider_dispute_id");

-- CreateIndex
CREATE INDEX "chargebacks_status_respond_by_idx" ON "chargebacks"("status", "respond_by");

-- CreateIndex
CREATE UNIQUE INDEX "reviews_preorder_id_key" ON "reviews"("preorder_id");

-- CreateIndex
CREATE INDEX "reviews_organisation_id_moderation_status_idx" ON "reviews"("organisation_id", "moderation_status");

-- CreateIndex
CREATE UNIQUE INDEX "price_books_code_country_code_currency_version_key" ON "price_books"("code", "country_code", "currency", "version");

-- CreateIndex
CREATE UNIQUE INDEX "price_book_items_price_book_id_item_code_key" ON "price_book_items"("price_book_id", "item_code");

-- CreateIndex
CREATE INDEX "payment_events_status_received_at_idx" ON "payment_events"("status", "received_at");

-- CreateIndex
CREATE UNIQUE INDEX "payment_events_provider_provider_event_id_key" ON "payment_events"("provider", "provider_event_id");

-- CreateIndex
CREATE INDEX "moderation_cases_status_subject_type_sla_due_at_idx" ON "moderation_cases"("status", "subject_type", "sla_due_at");

-- CreateIndex
CREATE INDEX "moderation_cases_subject_type_subject_id_idx" ON "moderation_cases"("subject_type", "subject_id");

-- CreateIndex
CREATE INDEX "audit_logs_organisation_id_resource_type_resource_id_create_idx" ON "audit_logs"("organisation_id", "resource_type", "resource_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_actor_id_created_at_idx" ON "audit_logs"("actor_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "outbox_events_published_at_occurred_at_idx" ON "outbox_events"("published_at", "occurred_at");

-- CreateIndex
CREATE INDEX "outbox_events_aggregate_type_aggregate_id_idx" ON "outbox_events"("aggregate_type", "aggregate_id");

-- CreateIndex
CREATE INDEX "idempotency_records_expires_at_idx" ON "idempotency_records"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_records_actor_id_operation_key_key" ON "idempotency_records"("actor_id", "operation", "key");

-- AddForeignKey
ALTER TABLE "user_identities" ADD CONSTRAINT "user_identities_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buyer_profiles" ADD CONSTRAINT "buyer_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_role_assignments" ADD CONSTRAINT "platform_role_assignments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consent_records" ADD CONSTRAINT "consent_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_principal_requests" ADD CONSTRAINT "data_principal_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_invite_code_id_fkey" FOREIGN KEY ("invite_code_id") REFERENCES "invite_codes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_converted_user_id_fkey" FOREIGN KEY ("converted_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referral_attributions" ADD CONSTRAINT "referral_attributions_referral_code_id_fkey" FOREIGN KEY ("referral_code_id") REFERENCES "referral_codes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referral_attributions" ADD CONSTRAINT "referral_attributions_referee_user_id_fkey" FOREIGN KEY ("referee_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organisations" ADD CONSTRAINT "organisations_primary_category_id_fkey" FOREIGN KEY ("primary_category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organisation_slug_history" ADD CONSTRAINT "organisation_slug_history_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_profiles" ADD CONSTRAINT "seller_profiles_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_profiles" ADD CONSTRAINT "seller_profiles_registered_address_id_fkey" FOREIGN KEY ("registered_address_id") REFERENCES "organisation_addresses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_profiles" ADD CONSTRAINT "seller_profiles_pickup_address_id_fkey" FOREIGN KEY ("pickup_address_id") REFERENCES "organisation_addresses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_profiles" ADD CONSTRAINT "seller_profiles_return_address_id_fkey" FOREIGN KEY ("return_address_id") REFERENCES "organisation_addresses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organisation_addresses" ADD CONSTRAINT "organisation_addresses_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kyc_checks" ADD CONSTRAINT "kyc_checks_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kyb_documents" ADD CONSTRAINT "kyb_documents_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kyb_documents" ADD CONSTRAINT "kyb_documents_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compliance_licences" ADD CONSTRAINT "compliance_licences_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payout_accounts" ADD CONSTRAINT "payout_accounts_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_linked_accounts" ADD CONSTRAINT "provider_linked_accounts_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_linked_accounts" ADD CONSTRAINT "provider_linked_accounts_payout_account_id_fkey" FOREIGN KEY ("payout_account_id") REFERENCES "payout_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agreement_acceptances" ADD CONSTRAINT "agreement_acceptances_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agreement_acceptances" ADD CONSTRAINT "agreement_acceptances_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_product_id_organisation_id_fkey" FOREIGN KEY ("product_id", "organisation_id") REFERENCES "products"("id", "organisation_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_media" ADD CONSTRAINT "product_media_product_id_organisation_id_fkey" FOREIGN KEY ("product_id", "organisation_id") REFERENCES "products"("id", "organisation_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_media" ADD CONSTRAINT "product_media_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_media" ADD CONSTRAINT "product_media_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batches" ADD CONSTRAINT "batches_product_id_organisation_id_fkey" FOREIGN KEY ("product_id", "organisation_id") REFERENCES "products"("id", "organisation_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batches" ADD CONSTRAINT "batches_current_terms_version_id_fkey" FOREIGN KEY ("current_terms_version_id") REFERENCES "batch_terms_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch_terms_versions" ADD CONSTRAINT "batch_terms_versions_batch_id_organisation_id_fkey" FOREIGN KEY ("batch_id", "organisation_id") REFERENCES "batches"("id", "organisation_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch_terms_versions" ADD CONSTRAINT "batch_terms_versions_platform_fee_book_id_fkey" FOREIGN KEY ("platform_fee_book_id") REFERENCES "price_books"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch_tiers" ADD CONSTRAINT "batch_tiers_terms_version_id_batch_id_organisation_id_fkey" FOREIGN KEY ("terms_version_id", "batch_id", "organisation_id") REFERENCES "batch_terms_versions"("id", "batch_id", "organisation_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch_tiers" ADD CONSTRAINT "batch_tiers_variant_id_organisation_id_fkey" FOREIGN KEY ("variant_id", "organisation_id") REFERENCES "product_variants"("id", "organisation_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch_delivery_zones" ADD CONSTRAINT "batch_delivery_zones_terms_version_id_batch_id_organisatio_fkey" FOREIGN KEY ("terms_version_id", "batch_id", "organisation_id") REFERENCES "batch_terms_versions"("id", "batch_id", "organisation_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch_amendments" ADD CONSTRAINT "batch_amendments_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch_amendment_responses" ADD CONSTRAINT "batch_amendment_responses_amendment_id_fkey" FOREIGN KEY ("amendment_id") REFERENCES "batch_amendments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch_amendment_responses" ADD CONSTRAINT "batch_amendment_responses_preorder_id_fkey" FOREIGN KEY ("preorder_id") REFERENCES "preorders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch_amendment_responses" ADD CONSTRAINT "batch_amendment_responses_buyer_user_id_fkey" FOREIGN KEY ("buyer_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch_updates" ADD CONSTRAINT "batch_updates_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_payments" ADD CONSTRAINT "external_payments_preorder_id_fkey" FOREIGN KEY ("preorder_id") REFERENCES "preorders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_payments" ADD CONSTRAINT "external_payments_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refund_obligations" ADD CONSTRAINT "refund_obligations_preorder_id_fkey" FOREIGN KEY ("preorder_id") REFERENCES "preorders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refund_obligations" ADD CONSTRAINT "refund_obligations_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch_interests" ADD CONSTRAINT "batch_interests_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch_interests" ADD CONSTRAINT "batch_interests_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch_interests" ADD CONSTRAINT "batch_interests_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "addresses" ADD CONSTRAINT "addresses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preorders" ADD CONSTRAINT "preorders_batch_id_organisation_id_fkey" FOREIGN KEY ("batch_id", "organisation_id") REFERENCES "batches"("id", "organisation_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preorders" ADD CONSTRAINT "preorders_terms_version_id_batch_id_organisation_id_fkey" FOREIGN KEY ("terms_version_id", "batch_id", "organisation_id") REFERENCES "batch_terms_versions"("id", "batch_id", "organisation_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preorders" ADD CONSTRAINT "preorders_buyer_user_id_fkey" FOREIGN KEY ("buyer_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preorders" ADD CONSTRAINT "preorders_address_id_fkey" FOREIGN KEY ("address_id") REFERENCES "addresses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preorder_items" ADD CONSTRAINT "preorder_items_preorder_id_fkey" FOREIGN KEY ("preorder_id") REFERENCES "preorders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preorder_items" ADD CONSTRAINT "preorder_items_tier_id_fkey" FOREIGN KEY ("tier_id") REFERENCES "batch_tiers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preorder_items" ADD CONSTRAINT "preorder_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_preorder_id_fkey" FOREIGN KEY ("preorder_id") REFERENCES "preorders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_platform_charge_id_fkey" FOREIGN KEY ("platform_charge_id") REFERENCES "platform_charges"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_transfers" ADD CONSTRAINT "provider_transfers_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_transfers" ADD CONSTRAINT "provider_transfers_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_transfers" ADD CONSTRAINT "provider_transfers_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_transfers" ADD CONSTRAINT "provider_transfers_linked_account_id_fkey" FOREIGN KEY ("linked_account_id") REFERENCES "provider_linked_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_preorder_id_fkey" FOREIGN KEY ("preorder_id") REFERENCES "preorders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_fee_credits" ADD CONSTRAINT "seller_fee_credits_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_charges" ADD CONSTRAINT "platform_charges_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_payout_account_id_fkey" FOREIGN KEY ("payout_account_id") REFERENCES "payout_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_linked_account_id_fkey" FOREIGN KEY ("linked_account_id") REFERENCES "provider_linked_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "ledger_journals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_invoices" ADD CONSTRAINT "seller_invoices_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_invoices" ADD CONSTRAINT "seller_invoices_preorder_id_fkey" FOREIGN KEY ("preorder_id") REFERENCES "preorders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_invoices" ADD CONSTRAINT "platform_invoices_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_withholdings" ADD CONSTRAINT "tax_withholdings_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dispatch_manifests" ADD CONSTRAINT "dispatch_manifests_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dispatch_manifests" ADD CONSTRAINT "dispatch_manifests_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_manifest_id_fkey" FOREIGN KEY ("manifest_id") REFERENCES "dispatch_manifests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_preorder_id_fkey" FOREIGN KEY ("preorder_id") REFERENCES "preorders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipment_events" ADD CONSTRAINT "shipment_events_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "shipments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grievances" ADD CONSTRAINT "grievances_preorder_id_fkey" FOREIGN KEY ("preorder_id") REFERENCES "preorders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grievances" ADD CONSTRAINT "grievances_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grievances" ADD CONSTRAINT "grievances_raised_by_user_id_fkey" FOREIGN KEY ("raised_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grievance_responses" ADD CONSTRAINT "grievance_responses_grievance_id_fkey" FOREIGN KEY ("grievance_id") REFERENCES "grievances"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chargebacks" ADD CONSTRAINT "chargebacks_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chargebacks" ADD CONSTRAINT "chargebacks_preorder_id_fkey" FOREIGN KEY ("preorder_id") REFERENCES "preorders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chargebacks" ADD CONSTRAINT "chargebacks_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_preorder_id_fkey" FOREIGN KEY ("preorder_id") REFERENCES "preorders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_buyer_user_id_fkey" FOREIGN KEY ("buyer_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_book_items" ADD CONSTRAINT "price_book_items_price_book_id_fkey" FOREIGN KEY ("price_book_id") REFERENCES "price_books"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ============================================================================
-- HAND-WRITTEN SQL (not expressible in schema.prisma)
-- ============================================================================
-- Everything below was appended by hand to the generated baseline. Prisma does not track
-- CHECK constraints, triggers, functions or RLS, so `migrate diff` ignores them. The partial
-- unique indexes ("PARTIAL UNIQUE INDEXES" below) are invisible to Prisma 6 as well; if a
-- future `migrate dev` proposes `DROP INDEX` for any of them, delete those lines from the
-- generated migration (packages/database/test/constraints.test.ts asserts they exist).
--
-- Error codes raised by the triggers (SQLSTATE, surfaced by Prisma as a raw DB error):
--   HL001  row is immutable / append-only
--   HL002  ledger journal does not balance (Σ ≠ 0, < 2 entries or mixed currency)  [I-1]
--   HL003  pre-order totals do not match its items                                [I-9]
--   HL004  refunds exceed the payment amount                                      [I-5]
--   HL005  child row of a non-DRAFT batch terms version                           [I-8]

CREATE SCHEMA IF NOT EXISTS app_private;
REVOKE ALL ON SCHEMA app_private FROM PUBLIC;

-- ----------------------------------------------------------------------------
-- CHECK constraints — generic column families
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  r record;
BEGIN
  -- Money in minor units is non-negative everywhere except the two signed columns.
  FOR r IN
    SELECT table_name, column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND column_name LIKE '%\_minor' ESCAPE '\'
      AND (table_name, column_name) NOT IN (('ledger_entries', 'amount_minor'), ('payouts', 'adjustments_minor'))
  LOOP
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (%I >= 0)',
      r.table_name, left(r.table_name || '_' || r.column_name || '_nonneg', 63), r.column_name);
  END LOOP;

  -- Basis points: 0 … 10000 (100 %).
  FOR r IN
    SELECT table_name, column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND column_name ~ '(^|_)bps(_|$)'
  LOOP
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (%I BETWEEN 0 AND 10000)',
      r.table_name, left(r.table_name || '_' || r.column_name || '_range', 63), r.column_name);
  END LOOP;

  -- ISO 4217 currency codes.
  FOR r IN
    SELECT table_name FROM information_schema.columns
    WHERE table_schema = 'public' AND column_name = 'currency'
  LOOP
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (currency ~ ''^[A-Z]{3}$'')',
      r.table_name, left(r.table_name || '_currency_iso', 63));
  END LOOP;

  -- Indian state codes (ISO 3166-2:IN suffix) and PIN codes.
  FOR r IN
    SELECT table_name, column_name FROM information_schema.columns
    WHERE table_schema = 'public'
      AND column_name IN ('state_code', 'gst_state_code', 'buyer_state_code', 'place_of_supply_state')
  LOOP
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (%I ~ ''^[A-Z]{2}$'')',
      r.table_name, left(r.table_name || '_' || r.column_name || '_format', 63), r.column_name);
  END LOOP;
  FOR r IN
    SELECT table_name FROM information_schema.columns
    WHERE table_schema = 'public' AND column_name = 'pincode'
  LOOP
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (pincode ~ ''^[1-9][0-9]{5}$'')',
      r.table_name, left(r.table_name || '_pincode_format', 63));
  END LOOP;

  -- E.164 phone numbers.
  FOR r IN
    SELECT table_name, column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND column_name LIKE '%phone\_e164' ESCAPE '\'
  LOOP
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (%I ~ ''^\+[1-9][0-9]{6,14}$'')',
      r.table_name, left(r.table_name || '_' || r.column_name || '_format', 63), r.column_name);
  END LOOP;

  -- Normalised e-mail columns are lower-case.
  FOR r IN
    SELECT table_name FROM information_schema.columns
    WHERE table_schema = 'public' AND column_name = 'email_normalized'
  LOOP
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (email_normalized = lower(email_normalized))',
      r.table_name, left(r.table_name || '_email_normalized_lower', 63));
  END LOOP;
END
$$;

-- ----------------------------------------------------------------------------
-- CHECK constraints — table-specific invariants (Plan 02 §9.4, Plan 01 §11.2)
-- ----------------------------------------------------------------------------

-- Identity & growth
ALTER TABLE public.invitations
  ADD CONSTRAINT invitations_role_not_owner CHECK (role <> 'OWNER'),
  ADD CONSTRAINT invitations_send_count_positive CHECK (send_count >= 1);
ALTER TABLE public.invite_codes
  ADD CONSTRAINT invite_codes_uses_within_max CHECK (max_uses >= 1 AND uses BETWEEN 0 AND max_uses);
ALTER TABLE public.consent_records
  ADD CONSTRAINT consent_records_action_valid CHECK (action IN ('GRANTED', 'WITHDRAWN'));
ALTER TABLE public.waitlist_entries
  ADD CONSTRAINT waitlist_entries_has_contact CHECK (email_normalized IS NOT NULL OR phone_e164 IS NOT NULL);
ALTER TABLE public.organisations
  ADD CONSTRAINT organisations_slug_format CHECK (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])$');
ALTER TABLE public.organisation_slug_history
  ADD CONSTRAINT organisation_slug_history_slug_format CHECK (old_slug ~ '^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])$');

-- Sellers
ALTER TABLE public.seller_profiles
  ADD CONSTRAINT seller_profiles_caps_positive CHECK (max_live_batches >= 0 AND max_batch_target_minor > 0),
  ADD CONSTRAINT seller_profiles_unregistered_has_no_gstin CHECK (gst_mode IS DISTINCT FROM 'UNREGISTERED_ENROLLED' OR gstin IS NULL),
  ADD CONSTRAINT seller_profiles_gstin_format CHECK (gstin IS NULL OR gstin ~ '^[0-9]{2}[A-Z0-9]{10}[0-9A-Z]Z[0-9A-Z]$'),
  ADD CONSTRAINT seller_profiles_verified_has_timestamp CHECK (verification_status <> 'VERIFIED' OR verified_at IS NOT NULL);
ALTER TABLE public.payout_accounts
  ADD CONSTRAINT payout_accounts_ifsc_format CHECK (ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$'),
  ADD CONSTRAINT payout_accounts_last4_format CHECK (account_last4 ~ '^[0-9A-Z]{1,4}$');
ALTER TABLE public.kyc_checks
  ADD CONSTRAINT kyc_checks_name_match_score_range CHECK (name_match_score IS NULL OR name_match_score BETWEEN 0 AND 100);

-- Catalogue
ALTER TABLE public.products
  ADD CONSTRAINT products_revisions_valid CHECK (current_revision >= 1 AND approved_revision >= 0 AND approved_revision <= current_revision);
ALTER TABLE public.product_variants
  ADD CONSTRAINT product_variants_mrp_positive CHECK (mrp_minor > 0),
  ADD CONSTRAINT product_variants_quantities_positive CHECK (
    net_quantity_value > 0 AND shipping_weight_grams > 0 AND length_mm > 0 AND width_mm > 0 AND height_mm > 0);
ALTER TABLE public.assets
  ADD CONSTRAINT assets_size_positive CHECK (size_bytes > 0),
  ADD CONSTRAINT assets_sha256_format CHECK (sha256 ~ '^[0-9a-f]{64}$');

-- Batches & terms
ALTER TABLE public.batches
  ADD CONSTRAINT batches_number_positive CHECK (number >= 1),
  ADD CONSTRAINT batches_counters_nonneg CHECK (reserved_units >= 0 AND committed_units >= 0 AND confirmed_preorder_count >= 0),
  -- I-4 backstop; the checkout path uses an atomic conditional UPDATE.
  ADD CONSTRAINT batches_units_within_max CHECK (max_units IS NULL OR committed_units + reserved_units <= max_units);
ALTER TABLE public.batch_terms_versions
  ADD CONSTRAINT batch_terms_versions_version_valid CHECK (major >= 1 AND minor >= 0),
  ADD CONSTRAINT batch_terms_versions_release_sums_to_100 CHECK (advance_bps + dispatch_bps + holdback_bps = 10000),
  ADD CONSTRAINT batch_terms_versions_target_positive CHECK (target_capital_minor > 0),
  ADD CONSTRAINT batch_terms_versions_units_valid CHECK (moq_units > 0 AND max_units >= moq_units AND max_units_per_buyer > 0),
  ADD CONSTRAINT batch_terms_versions_dates_ordered CHECK (
    opens_at < cutoff_at
    AND cutoff_at <= est_production_start_at
    AND cutoff_at <= est_dispatch_from
    AND est_dispatch_from <= est_dispatch_by
    AND est_dispatch_by <= dispatch_deadline_at),
  ADD CONSTRAINT batch_terms_versions_return_window_nonneg CHECK (return_window_days >= 0),
  ADD CONSTRAINT batch_terms_versions_max_preorder_positive CHECK (max_preorder_total_minor IS NULL OR max_preorder_total_minor > 0),
  ADD CONSTRAINT batch_terms_versions_published_has_checksum CHECK (
    status = 'DRAFT' OR (checksum_sha256 IS NOT NULL AND published_at IS NOT NULL)),
  ADD CONSTRAINT batch_terms_versions_checksum_format CHECK (checksum_sha256 IS NULL OR checksum_sha256 ~ '^[0-9a-f]{64}$');
ALTER TABLE public.batch_tiers
  ADD CONSTRAINT batch_tiers_price_positive CHECK (price_minor > 0),
  -- I-10
  ADD CONSTRAINT batch_tiers_price_within_mrp CHECK (price_minor <= mrp_minor),
  ADD CONSTRAINT batch_tiers_quantities_positive CHECK (
    units_per_item > 0 AND max_qty_per_buyer > 0 AND (max_items IS NULL OR max_items > 0));
ALTER TABLE public.batch_delivery_zones
  ADD CONSTRAINT batch_delivery_zones_transit_nonneg CHECK (est_transit_days >= 0);

-- Pre-orders (I-5, I-9)
ALTER TABLE public.preorders
  ADD CONSTRAINT preorders_total_is_subtotal_plus_delivery CHECK (total_minor = items_subtotal_minor + delivery_fee_minor),
  ADD CONSTRAINT preorders_total_positive CHECK (total_minor > 0),
  ADD CONSTRAINT preorders_units_positive CHECK (units > 0),
  ADD CONSTRAINT preorders_paid_within_total CHECK (paid_minor <= total_minor),
  ADD CONSTRAINT preorders_refunded_within_paid CHECK (refunded_minor <= paid_minor),
  ADD CONSTRAINT preorders_terms_checksum_format CHECK (terms_checksum_sha256 ~ '^[0-9a-f]{64}$');
ALTER TABLE public.preorder_items
  ADD CONSTRAINT preorder_items_quantity_positive CHECK (quantity > 0 AND units_per_item > 0),
  ADD CONSTRAINT preorder_items_line_total CHECK (line_total_minor = quantity::bigint * unit_price_minor);

-- Payments, refunds, payouts, ledger
ALTER TABLE public.payments
  ADD CONSTRAINT payments_amount_positive CHECK (amount_minor > 0),
  ADD CONSTRAINT payments_refunded_within_amount CHECK (refunded_minor <= amount_minor),
  ADD CONSTRAINT payments_purpose_subject CHECK (
    (purpose = 'PREORDER' AND preorder_id IS NOT NULL AND platform_charge_id IS NULL)
    OR (purpose = 'PLATFORM_CHARGE' AND platform_charge_id IS NOT NULL AND preorder_id IS NULL));
ALTER TABLE public.provider_transfers
  ADD CONSTRAINT provider_transfers_amount_positive CHECK (amount_minor > 0),
  ADD CONSTRAINT provider_transfers_reversed_within_amount CHECK (reversed_minor <= amount_minor);
ALTER TABLE public.refunds
  ADD CONSTRAINT refunds_amount_positive CHECK (amount_minor > 0),
  ADD CONSTRAINT refunds_attempts_nonneg CHECK (attempts >= 0),
  ADD CONSTRAINT refunds_manual_approver_differs CHECK (approved_by_id IS NULL OR initiated_by <> 'ADMIN:' || approved_by_id::text);
ALTER TABLE public.payouts
  -- I-6 maker-checker
  ADD CONSTRAINT payouts_maker_checker CHECK (approved_by_id IS NULL OR requested_by_id IS NULL OR approved_by_id <> requested_by_id),
  ADD CONSTRAINT payouts_net_formula CHECK (
    net_minor = gross_minor - commission_minor - gst_on_commission_minor - tcs_minor - tds_minor - adjustments_minor),
  ADD CONSTRAINT payouts_approved_before_release CHECK (
    status NOT IN ('APPROVED', 'RELEASING', 'RELEASED') OR approved_by_id IS NOT NULL);
ALTER TABLE public.ledger_entries
  ADD CONSTRAINT ledger_entries_amount_nonzero CHECK (amount_minor <> 0);
ALTER TABLE public.seller_fee_credits
  ADD CONSTRAINT seller_fee_credits_usage_within_cap CHECK (gmv_cap_minor > 0 AND gmv_used_minor <= gmv_cap_minor);
ALTER TABLE public.external_payments
  ADD CONSTRAINT external_payments_amount_positive CHECK (amount_minor > 0);
ALTER TABLE public.refund_obligations
  ADD CONSTRAINT refund_obligations_amount_positive CHECK (amount_minor > 0),
  ADD CONSTRAINT refund_obligations_deadlines_ordered CHECK (due_start_by <= due_complete_by);
ALTER TABLE public.chargebacks
  ADD CONSTRAINT chargebacks_amount_positive CHECK (amount_minor > 0);
ALTER TABLE public.seller_invoices
  ADD CONSTRAINT seller_invoices_total_formula CHECK (total_minor = taxable_minor + cgst_minor + sgst_minor + igst_minor),
  ADD CONSTRAINT seller_invoices_igst_xor_cgst_sgst CHECK (igst_minor = 0 OR (cgst_minor = 0 AND sgst_minor = 0));
ALTER TABLE public.platform_invoices
  ADD CONSTRAINT platform_invoices_total_formula CHECK (total_minor = taxable_minor + gst_minor);
ALTER TABLE public.tax_withholdings
  ADD CONSTRAINT tax_withholdings_period_format CHECK (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');

-- Trust & safety
ALTER TABLE public.reviews
  ADD CONSTRAINT reviews_rating_range CHECK (rating BETWEEN 1 AND 5);
ALTER TABLE public.grievances
  ADD CONSTRAINT grievances_deadlines_ordered CHECK (acknowledge_by <= resolve_by);

-- ----------------------------------------------------------------------------
-- PARTIAL UNIQUE INDEXES (Prisma 6 cannot model `WHERE`; keep out of generated diffs)
-- ----------------------------------------------------------------------------
CREATE UNIQUE INDEX platform_role_assignments_active_key
  ON public.platform_role_assignments (user_id, role) WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX invitations_pending_key
  ON public.invitations (organisation_id, email_normalized) WHERE accepted_at IS NULL AND revoked_at IS NULL;
CREATE UNIQUE INDEX batch_terms_versions_one_published_key
  ON public.batch_terms_versions (batch_id) WHERE status = 'PUBLISHED';
CREATE UNIQUE INDEX batch_terms_versions_one_draft_key
  ON public.batch_terms_versions (batch_id) WHERE status = 'DRAFT';
CREATE UNIQUE INDEX payout_accounts_one_primary_key
  ON public.payout_accounts (organisation_id) WHERE is_primary AND status <> 'DISABLED';
CREATE UNIQUE INDEX addresses_one_default_key
  ON public.addresses (user_id) WHERE is_default AND deleted_at IS NULL;
CREATE UNIQUE INDEX batch_interests_batch_contact_key
  ON public.batch_interests (batch_id, contact_ref) WHERE cancelled_at IS NULL AND batch_id IS NOT NULL AND contact_ref IS NOT NULL;
CREATE UNIQUE INDEX batch_interests_batch_user_key
  ON public.batch_interests (batch_id, user_id) WHERE cancelled_at IS NULL AND batch_id IS NOT NULL AND user_id IS NOT NULL;
CREATE UNIQUE INDEX batch_interests_product_contact_key
  ON public.batch_interests (product_id, contact_ref) WHERE cancelled_at IS NULL AND batch_id IS NULL AND contact_ref IS NOT NULL;
-- One live payout per batch and tranche type (prevents double release).
CREATE UNIQUE INDEX payouts_one_active_per_type_key
  ON public.payouts (batch_id, type) WHERE status NOT IN ('CANCELLED', 'FAILED');

-- ----------------------------------------------------------------------------
-- Trigger functions (schema app_private, not exposed through the Data API)
-- ----------------------------------------------------------------------------

-- Append-only tables. A DELETE is allowed only when the trigger was created with the argument
-- 'allow_purge' and the session set `SET LOCAL hunchlabs.retention_purge = 'on'` (retention jobs).
CREATE OR REPLACE FUNCTION app_private.reject_mutation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'DELETE' AND TG_NARGS > 0 AND TG_ARGV[0] = 'allow_purge'
     AND coalesce(current_setting('hunchlabs.retention_purge', true), '') = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'HL001: % on %.% is not allowed: the table is append-only', TG_OP, TG_TABLE_SCHEMA, TG_TABLE_NAME
    USING ERRCODE = 'HL001';
END
$$;

CREATE TRIGGER ledger_journals_append_only BEFORE UPDATE OR DELETE ON public.ledger_journals
  FOR EACH ROW EXECUTE FUNCTION app_private.reject_mutation();
CREATE TRIGGER ledger_entries_append_only BEFORE UPDATE OR DELETE ON public.ledger_entries
  FOR EACH ROW EXECUTE FUNCTION app_private.reject_mutation();
CREATE TRIGGER agreement_acceptances_append_only BEFORE UPDATE OR DELETE ON public.agreement_acceptances
  FOR EACH ROW EXECUTE FUNCTION app_private.reject_mutation();
CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION app_private.reject_mutation('allow_purge');
CREATE TRIGGER payment_events_no_delete BEFORE DELETE ON public.payment_events
  FOR EACH ROW EXECUTE FUNCTION app_private.reject_mutation('allow_purge');
CREATE TRIGGER kyc_checks_no_delete BEFORE DELETE ON public.kyc_checks
  FOR EACH ROW EXECUTE FUNCTION app_private.reject_mutation();

-- payment_events: only the processing columns may change.
CREATE OR REPLACE FUNCTION app_private.guard_payment_event_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  mutable text[] := ARRAY['status', 'attempts', 'last_error', 'processed_at', 'subject_type', 'subject_id'];
BEGIN
  IF (to_jsonb(NEW) - mutable) IS DISTINCT FROM (to_jsonb(OLD) - mutable) THEN
    RAISE EXCEPTION 'HL001: payment_events rows are immutable except processing columns' USING ERRCODE = 'HL001';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER payment_events_guard_update BEFORE UPDATE ON public.payment_events
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_payment_event_update();

-- kyc_checks: evidence; may be completed while PENDING, never edited afterwards.
CREATE OR REPLACE FUNCTION app_private.guard_kyc_check_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF OLD.status <> 'PENDING' THEN
    RAISE EXCEPTION 'HL001: kyc_checks row % is final (status %)', OLD.id, OLD.status USING ERRCODE = 'HL001';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER kyc_checks_guard_update BEFORE UPDATE ON public.kyc_checks
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_kyc_check_update();

-- consent_records: append-only; DELETE allowed (erasure); the only permitted UPDATE is the
-- FK action that nulls user_id when a user row is erased.
CREATE OR REPLACE FUNCTION app_private.guard_consent_record_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.user_id IS NULL AND (to_jsonb(NEW) - 'user_id') = (to_jsonb(OLD) - 'user_id') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'HL001: consent_records are append-only: insert a new GRANTED/WITHDRAWN row instead'
    USING ERRCODE = 'HL001';
END
$$;
CREATE TRIGGER consent_records_guard_update BEFORE UPDATE ON public.consent_records
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_consent_record_update();

-- I-8: a PUBLISHED terms version never changes; it may only move to SUPERSEDED. SUPERSEDED is
-- final. Only DRAFT versions can be deleted.
CREATE OR REPLACE FUNCTION app_private.guard_batch_terms_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  mutable text[] := ARRAY['status', 'superseded_at', 'updated_at'];
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'DRAFT' THEN
      RAISE EXCEPTION 'HL001: batch terms version % is % and cannot be deleted', OLD.id, OLD.status USING ERRCODE = 'HL001';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status = 'DRAFT' THEN
    IF NEW.status = 'SUPERSEDED' THEN
      RAISE EXCEPTION 'HL001: a DRAFT terms version cannot be superseded' USING ERRCODE = 'HL001';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'PUBLISHED' AND NEW.status IN ('PUBLISHED', 'SUPERSEDED')
     AND (to_jsonb(NEW) - mutable) = (to_jsonb(OLD) - mutable) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'HL001: batch terms version % is % and immutable', OLD.id, OLD.status USING ERRCODE = 'HL001';
END
$$;
CREATE TRIGGER batch_terms_versions_immutable BEFORE UPDATE OR DELETE ON public.batch_terms_versions
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_batch_terms_version();

-- Tiers and zones belong to a terms version; they can change only while it is DRAFT.
CREATE OR REPLACE FUNCTION app_private.guard_terms_child() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  v_status text;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT status::text INTO v_status FROM public.batch_terms_versions WHERE id = OLD.terms_version_id;
    IF v_status IS NOT NULL AND v_status <> 'DRAFT' THEN
      RAISE EXCEPTION 'HL005: %: terms version % is %', TG_TABLE_NAME, OLD.terms_version_id, v_status USING ERRCODE = 'HL005';
    END IF;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT status::text INTO v_status FROM public.batch_terms_versions WHERE id = NEW.terms_version_id;
    IF v_status IS NOT NULL AND v_status <> 'DRAFT' THEN
      RAISE EXCEPTION 'HL005: %: terms version % is %', TG_TABLE_NAME, NEW.terms_version_id, v_status USING ERRCODE = 'HL005';
    END IF;
    RETURN NEW;
  END IF;
  RETURN OLD;
END
$$;
CREATE TRIGGER batch_tiers_guard BEFORE INSERT OR UPDATE OR DELETE ON public.batch_tiers
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_terms_child();
CREATE TRIGGER batch_delivery_zones_guard BEFORE INSERT OR UPDATE OR DELETE ON public.batch_delivery_zones
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_terms_child();

-- I-1: every journal has ≥ 2 entries, Σ amount = 0, one currency. Deferred to commit so the
-- journal and its entries can be written in any order inside one transaction.
CREATE OR REPLACE FUNCTION app_private.check_ledger_journal_balanced() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  v_journal uuid;
  v_currency text;
  v_count bigint;
  v_sum numeric;
  v_mixed bigint;
BEGIN
  IF TG_TABLE_NAME = 'ledger_journals' THEN
    v_journal := NEW.id;
  ELSE
    v_journal := NEW.journal_id;
  END IF;

  SELECT j.currency, count(e.id), coalesce(sum(e.amount_minor), 0), count(e.id) FILTER (WHERE e.currency <> j.currency)
    INTO v_currency, v_count, v_sum, v_mixed
    FROM public.ledger_journals j
    LEFT JOIN public.ledger_entries e ON e.journal_id = j.id
   WHERE j.id = v_journal
   GROUP BY j.id, j.currency;

  IF v_count < 2 OR v_sum <> 0 OR v_mixed > 0 THEN
    RAISE EXCEPTION 'HL002: ledger journal % is unbalanced (entries %, sum %, mixed-currency entries %)',
      v_journal, v_count, v_sum, v_mixed USING ERRCODE = 'HL002';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER ledger_journals_balanced AFTER INSERT ON public.ledger_journals
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app_private.check_ledger_journal_balanced();
CREATE CONSTRAINT TRIGGER ledger_entries_balanced AFTER INSERT ON public.ledger_entries
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app_private.check_ledger_journal_balanced();

-- I-9: items_subtotal_minor = Σ line_total_minor, units = Σ quantity × units_per_item, ≥ 1 item.
CREATE OR REPLACE FUNCTION app_private.check_preorder_items_total() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  v_id uuid;
  v_subtotal bigint;
  v_units integer;
  v_count bigint;
  v_sum numeric;
  v_units_sum numeric;
BEGIN
  IF TG_TABLE_NAME = 'preorders' THEN
    v_id := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN
    v_id := OLD.preorder_id;
  ELSE
    v_id := NEW.preorder_id;
  END IF;

  SELECT items_subtotal_minor, units INTO v_subtotal, v_units FROM public.preorders WHERE id = v_id;
  IF NOT FOUND THEN
    RETURN NULL; -- the pre-order itself was deleted in this transaction
  END IF;

  SELECT count(*), coalesce(sum(line_total_minor), 0), coalesce(sum(quantity::bigint * units_per_item), 0)
    INTO v_count, v_sum, v_units_sum
    FROM public.preorder_items WHERE preorder_id = v_id;

  IF v_count = 0 OR v_sum <> v_subtotal OR v_units_sum <> v_units THEN
    RAISE EXCEPTION 'HL003: pre-order % totals do not match its items (items %, Σ line totals % vs subtotal %, Σ units % vs units %)',
      v_id, v_count, v_sum, v_subtotal, v_units_sum, v_units USING ERRCODE = 'HL003';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER preorders_items_total AFTER INSERT OR UPDATE OF items_subtotal_minor, units ON public.preorders
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app_private.check_preorder_items_total();
CREATE CONSTRAINT TRIGGER preorder_items_total AFTER INSERT OR UPDATE OR DELETE ON public.preorder_items
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app_private.check_preorder_items_total();

-- I-5: Σ non-failed refunds per payment ≤ payment amount.
CREATE OR REPLACE FUNCTION app_private.check_refunds_within_payment() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  v_amount bigint;
  v_sum numeric;
BEGIN
  SELECT amount_minor INTO v_amount FROM public.payments WHERE id = NEW.payment_id;
  SELECT coalesce(sum(amount_minor), 0) INTO v_sum
    FROM public.refunds WHERE payment_id = NEW.payment_id AND status <> 'FAILED';
  IF v_sum > v_amount THEN
    RAISE EXCEPTION 'HL004: refunds for payment % total % which exceeds the payment amount %', NEW.payment_id, v_sum, v_amount
      USING ERRCODE = 'HL004';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER refunds_within_payment AFTER INSERT OR UPDATE OF amount_minor, status, payment_id ON public.refunds
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app_private.check_refunds_within_payment();

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app_private FROM PUBLIC;

-- ----------------------------------------------------------------------------
-- Row Level Security: enabled with NO policies on every table (deny-all for the Supabase
-- Data API). The API connects as a BYPASSRLS/owner role; browsers never query tables directly
-- (Plan 01 §11.1).
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tablename);
  END LOOP;
END
$$;

-- ----------------------------------------------------------------------------
-- Supabase Data API roles get nothing. Guarded so the migration also runs on plain Postgres
-- (local Docker, CI) where these roles do not exist.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', role_name);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', role_name);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', role_name);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', role_name);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', role_name);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I', role_name);
      EXECUTE format('REVOKE ALL ON SCHEMA app_private FROM %I', role_name);
    END IF;
  END LOOP;
END
$$;

-- ----------------------------------------------------------------------------
-- Supabase-only: read helpers over `auth.*` (Plan 01 §6.4) and the before-user-created hook
-- (Plan 01 §4.3). Created only when the `auth` schema exists, so local Docker Postgres and CI
-- skip them. plpgsql bodies are not validated at creation, so a missing auth column fails at
-- call time (spike S-5), not during the migration. No foreign keys point into `auth`.
-- ----------------------------------------------------------------------------
DO $outer$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users') THEN
    RAISE NOTICE 'auth schema not present: skipping identity_private and auth_hooks functions';
    RETURN;
  END IF;

  EXECUTE 'CREATE SCHEMA IF NOT EXISTS identity_private';
  EXECUTE 'REVOKE ALL ON SCHEMA identity_private FROM PUBLIC';

  EXECUTE $f$
    CREATE OR REPLACE FUNCTION identity_private.auth_user_snapshot(p_user_id uuid)
    RETURNS TABLE (
      id uuid, email text, phone text, email_confirmed_at timestamptz, phone_confirmed_at timestamptz,
      identities jsonb, has_verified_totp boolean
    )
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $body$
    BEGIN
      RETURN QUERY
      SELECT u.id, u.email::text, u.phone::text, u.email_confirmed_at, u.phone_confirmed_at,
             coalesce((SELECT jsonb_agg(jsonb_build_object(
                         'provider', i.provider, 'created_at', i.created_at, 'last_sign_in_at', i.last_sign_in_at))
                         FROM auth.identities i WHERE i.user_id = u.id), '[]'::jsonb),
             EXISTS (SELECT 1 FROM auth.mfa_factors f
                      WHERE f.user_id = u.id AND f.factor_type::text = 'totp' AND f.status::text = 'verified')
        FROM auth.users u
       WHERE u.id = p_user_id;
    END
    $body$
  $f$;

  EXECUTE $f$
    CREATE OR REPLACE FUNCTION identity_private.session_state(p_session_id uuid)
    RETURNS TABLE (
      session_exists boolean, created_at timestamptz, refreshed_at timestamp, not_after timestamptz,
      user_agent text, ip text
    )
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $body$
    BEGIN
      RETURN QUERY
      SELECT true, s.created_at, s.refreshed_at, s.not_after, s.user_agent::text, host(s.ip)::text
        FROM auth.sessions s
       WHERE s.id = p_session_id;
      IF NOT FOUND THEN
        RETURN QUERY SELECT false, NULL::timestamptz, NULL::timestamp, NULL::timestamptz, NULL::text, NULL::text;
      END IF;
    END
    $body$
  $f$;

  EXECUTE $f$
    CREATE OR REPLACE FUNCTION identity_private.user_session_ips(p_user_id uuid, p_since timestamptz, p_salt text DEFAULT '')
    RETURNS TABLE (ip_hash text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $body$
    BEGIN
      RETURN QUERY
      SELECT DISTINCT encode(pg_catalog.sha256(convert_to(p_salt || host(s.ip), 'UTF8')), 'hex')
        FROM auth.sessions s
       WHERE s.user_id = p_user_id AND s.created_at >= p_since AND s.ip IS NOT NULL;
    END
    $body$
  $f$;

  EXECUTE 'REVOKE ALL ON ALL FUNCTIONS IN SCHEMA identity_private FROM PUBLIC';
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON SCHEMA identity_private FROM anon';
    EXECUTE 'REVOKE ALL ON ALL FUNCTIONS IN SCHEMA identity_private FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON SCHEMA identity_private FROM authenticated';
    EXECUTE 'REVOKE ALL ON ALL FUNCTIONS IN SCHEMA identity_private FROM authenticated';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'prisma') THEN
    EXECUTE 'GRANT USAGE ON SCHEMA identity_private TO prisma';
    EXECUTE 'GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA identity_private TO prisma';
  END IF;

  -- before_user_created: reject sign-ups whose phone is present and not an Indian mobile.
  EXECUTE 'CREATE SCHEMA IF NOT EXISTS auth_hooks';
  EXECUTE 'REVOKE ALL ON SCHEMA auth_hooks FROM PUBLIC';
  EXECUTE $f$
    CREATE OR REPLACE FUNCTION auth_hooks.before_user_created(event jsonb)
    RETURNS jsonb
    LANGUAGE plpgsql STABLE SET search_path = '' AS $body$
    DECLARE
      v_phone text := nullif(event -> 'user' ->> 'phone', '');
    BEGIN
      IF v_phone IS NOT NULL AND v_phone !~ '^\+?91[6-9][0-9]{9}$' THEN
        RETURN jsonb_build_object('error', jsonb_build_object(
          'http_code', 400, 'message', 'Only Indian mobile numbers (+91) can sign up.'));
      END IF;
      RETURN '{}'::jsonb;
    END
    $body$
  $f$;
  EXECUTE 'REVOKE ALL ON FUNCTION auth_hooks.before_user_created(jsonb) FROM PUBLIC';
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON SCHEMA auth_hooks FROM anon';
    EXECUTE 'REVOKE ALL ON FUNCTION auth_hooks.before_user_created(jsonb) FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON SCHEMA auth_hooks FROM authenticated';
    EXECUTE 'REVOKE ALL ON FUNCTION auth_hooks.before_user_created(jsonb) FROM authenticated';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin') THEN
    EXECUTE 'GRANT USAGE ON SCHEMA auth_hooks TO supabase_auth_admin';
    EXECUTE 'GRANT EXECUTE ON FUNCTION auth_hooks.before_user_created(jsonb) TO supabase_auth_admin';
  END IF;
END
$outer$;

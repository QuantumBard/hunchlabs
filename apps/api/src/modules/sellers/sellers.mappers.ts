import type {
  AgreementAcceptanceDto,
  ComplianceLicenceDto,
  IndianStateCode,
  KybDocumentDto,
  KycCheckDto,
  OrganisationAddressDto,
  OrganisationDto,
  PayoutAccountDto,
  SellerAgreementCode,
  SellerProfileDto,
} from '@hunchlabs/contracts';
import type {
  AgreementAcceptance,
  ComplianceLicence,
  KybDocument,
  KycCheck,
  Organisation,
  OrganisationAddress,
  PayoutAccount,
  SellerProfile,
} from '@hunchlabs/database';

import { iso, isoOrNull, minorToNumber } from './shared/values';

export type ProfileWithAddresses = SellerProfile & {
  registeredAddress: OrganisationAddress | null;
  pickupAddress: OrganisationAddress | null;
  returnAddress: OrganisationAddress | null;
};

export const PROFILE_ADDRESS_INCLUDE = { registeredAddress: true, pickupAddress: true, returnAddress: true } as const;

export function toOrganisationDto(organisation: Organisation, profile: SellerProfile | null): OrganisationDto {
  return {
    id: organisation.id,
    slug: organisation.slug,
    displayName: organisation.displayName,
    legalEntityType: profile?.legalEntityType ?? null,
    status: organisation.status,
    primaryCategoryId: organisation.primaryCategoryId,
    homeStateCode: (profile?.gstStateCode as IndianStateCode | undefined) ?? null,
    website: organisation.website,
    logoAssetId: organisation.logoAssetId,
    slugLockedAt: isoOrNull(organisation.slugLockedAt),
    verificationStatus: profile?.verificationStatus ?? 'NOT_STARTED',
    tier: profile?.tier ?? 'NEW',
    createdAt: iso(organisation.createdAt),
    updatedAt: iso(organisation.updatedAt),
  };
}

export function toAddressDto(address: OrganisationAddress | null): OrganisationAddressDto | null {
  if (!address) return null;
  return {
    id: address.id,
    kind: address.kind,
    line1: address.line1,
    line2: address.line2,
    city: address.city,
    district: address.district,
    stateCode: address.stateCode as IndianStateCode,
    pincode: address.pincode,
    verifiedFrom: address.verifiedFrom,
  };
}

/** Masked: PAN as last four + holder type only; the signatory PAN is never returned. */
export function toSellerProfileDto(profile: ProfileWithAddresses): SellerProfileDto {
  return {
    organisationId: profile.organisationId,
    legalName: profile.legalName,
    tradeName: profile.tradeName,
    legalEntityType: profile.legalEntityType,
    panLast4: profile.panLast4,
    panHolderType: profile.panHolderType,
    gstMode: profile.gstMode,
    gstin: profile.gstin,
    gstEnrolmentId: profile.gstEnrolmentId,
    gstStateCode: profile.gstStateCode as IndianStateCode,
    cinOrLlpin: profile.cinOrLlpin,
    udyamNumber: profile.udyamNumber,
    registeredAddress: toAddressDto(profile.registeredAddress),
    pickupAddress: toAddressDto(profile.pickupAddress),
    returnAddress: toAddressDto(profile.returnAddress),
    supportEmail: profile.supportEmail,
    supportPhoneE164: profile.supportPhoneE164,
    grievanceName: profile.grievanceName,
    grievanceDesignation: profile.grievanceDesignation,
    grievanceEmail: profile.grievanceEmail,
    grievancePhoneE164: profile.grievancePhoneE164,
    authorisedSignatoryName: profile.authorisedSignatoryName,
    authorisedSignatoryDesignation: profile.authorisedSignatoryDesignation,
    verificationStatus: profile.verificationStatus,
    verifiedAt: isoOrNull(profile.verifiedAt),
    tier: profile.tier,
    maxLiveBatches: profile.maxLiveBatches,
    maxBatchTargetMinor: minorToNumber(profile.maxBatchTargetMinor),
    riskHold: profile.riskHold,
    updatedAt: iso(profile.updatedAt),
  };
}

type SummaryValue = string | number | boolean | null;

/** Redacted provider summary: primitives only; the internal `subjectRef` is not exposed. */
export function toKycCheckDto(check: KycCheck): KycCheckDto {
  const raw = (check.resultSummary ?? {}) as Record<string, unknown>;
  const resultSummary: Record<string, SummaryValue> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (key === 'subjectRef') continue;
    if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) resultSummary[key] = value as SummaryValue;
    else resultSummary[key] = JSON.stringify(value);
  }
  return {
    id: check.id,
    checkType: check.checkType,
    provider: check.provider,
    status: check.status,
    nameMatchScore: check.nameMatchScore,
    resultSummary,
    performedAt: iso(check.performedAt),
    expiresAt: isoOrNull(check.expiresAt),
  };
}

export function toKybDocumentDto(document: KybDocument): KybDocumentDto {
  return {
    id: document.id,
    docType: document.docType as KybDocumentDto['docType'],
    assetId: document.assetId,
    status: document.status,
    rejectionReason: document.rejectionReason,
    createdAt: iso(document.createdAt),
  };
}

export function toLicenceDto(licence: ComplianceLicence): ComplianceLicenceDto {
  return {
    id: licence.id,
    licenceType: licence.licenceType as ComplianceLicenceDto['licenceType'],
    number: licence.number,
    issuedTo: licence.issuedTo,
    validFrom: isoOrNull(licence.validFrom),
    validUntil: isoOrNull(licence.validUntil),
    verificationStatus: licence.verificationStatus,
    documentAssetId: licence.documentAssetId,
  };
}

/** Masked view (`finance:read`): never the account number. */
export function toPayoutAccountDto(account: PayoutAccount): PayoutAccountDto {
  return {
    id: account.id,
    accountHolderName: account.accountHolderName,
    accountLast4: account.accountLast4,
    ifsc: account.ifsc,
    status: account.status,
    isPrimary: account.isPrimary,
    coolingOffUntil: isoOrNull(account.coolingOffUntil),
    createdAt: iso(account.createdAt),
  };
}

export function toAgreementDto(acceptance: AgreementAcceptance): AgreementAcceptanceDto {
  return {
    id: acceptance.id,
    documentCode: acceptance.documentCode as SellerAgreementCode,
    documentVersion: acceptance.documentVersion,
    acceptedByUserId: acceptance.userId,
    acceptedAt: iso(acceptance.acceptedAt),
  };
}

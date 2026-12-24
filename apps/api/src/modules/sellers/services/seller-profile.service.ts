import { Injectable } from '@nestjs/common';
import type { TenantContext } from '@hunchlabs/auth';
import {
  COMPLIANCE_SCHEMAS,
  type ComplianceSchemaId,
  type CinCheckRequest,
  type FssaiCheckRequest,
  gstinPan,
  type GstinCheckRequest,
  gstinStateCode,
  type KycCheckDto,
  type OrganisationAddressInput,
  type PanCheckRequest,
  type SellerProfileDto,
  type SellerVerificationDto,
  type SubmitSellerProfileInput,
  type UdyamCheckRequest,
  type UpdateSellerProfileInput,
  type VerificationChecklistItemCode,
} from '@hunchlabs/contracts';
import type { OrganisationAddress, Prisma, SellerProfile } from '@hunchlabs/database';
import {
  assertSellerVerificationTransition,
  type SellerTier,
  type SellerVerificationStatus,
  sellerResubmissionBlockers,
} from '@hunchlabs/domain';

import { forbidden, notFound } from '../../../common/errors/api.exception';
import { AuditService } from '../../../infrastructure/platform/audit.service';
import { OutboxService } from '../../../infrastructure/platform/outbox.service';
import { PiiHasher } from '../../../infrastructure/platform/pii-hasher.service';
import { PrismaService, type PrismaTx } from '../../../infrastructure/prisma/prisma.service';
import { ModerationCaseService } from '../../moderation/core/moderation-case.service';
import { KycChecksService } from '../kyc/kyc-checks.service';
import { PROFILE_ADDRESS_INCLUDE, type ProfileWithAddresses, toKycCheckDto, toSellerProfileDto } from '../sellers.mappers';
import { FieldCipher } from '../shared/field-cipher';
import { conflict, invalidState, isUniqueViolation, issue, unprocessable, type ValidationIssue } from '../shared/http';
import { isoOrNull, minorToNumber } from '../shared/values';
import { SellerPolicyService } from './seller-policy.service';
import {
  buildVerificationChecklist,
  type ChecklistCheck,
  CURRENT_SELLER_AGREEMENT_VERSIONS,
  sellerCapabilities,
  submissionBlockers,
} from './verification-checklist';

/** Profile edits are blocked while a reviewer is looking at it, or once suspended/offboarded. */
const EDIT_LOCKED: ReadonlySet<string> = new Set(['SUBMITTED', 'IN_REVIEW', 'SUSPENDED', 'OFFBOARDED']);

/** PAN holder type (4th character) expected per legal entity type (Plan 02 §3.2). */
export const PAN_HOLDER_TYPES: Readonly<Record<string, readonly string[]>> = {
  INDIVIDUAL: ['P'],
  SOLE_PROPRIETORSHIP: ['P'],
  PARTNERSHIP: ['F'],
  LLP: ['F'],
  PRIVATE_LIMITED: ['C'],
  ONE_PERSON_COMPANY: ['C'],
  PUBLIC_LIMITED: ['C'],
};

const COMPANY_TYPES = new Set(['PRIVATE_LIMITED', 'ONE_PERSON_COMPANY', 'PUBLIC_LIMITED']);

export type KycCheckRoute = 'pan' | 'gstin' | 'cin' | 'udyam' | 'fssai';

export interface KybDecisionInput {
  organisationId: string;
  decision: 'APPROVE' | 'REQUEST_CHANGES' | 'REJECT';
  actorId: string;
  requestId: string;
  now: Date;
}

@Injectable()
export class SellerProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    private readonly cipher: FieldCipher,
    private readonly hasher: PiiHasher,
    private readonly kyc: KycChecksService,
    private readonly cases: ModerationCaseService,
    private readonly policy: SellerPolicyService,
  ) {}

  async load(organisationId: string, client: PrismaTx | PrismaService = this.prisma): Promise<ProfileWithAddresses> {
    const profile = await client.sellerProfile.findUnique({ where: { organisationId }, include: PROFILE_ADDRESS_INCLUDE });
    if (!profile) throw notFound('Seller profile not found.');
    return profile;
  }

  async get(organisationId: string): Promise<SellerProfileDto> {
    return toSellerProfileDto(await this.load(organisationId));
  }

  // ---------------------------------------------------------------------------------------
  // PATCH /seller-profile
  // ---------------------------------------------------------------------------------------

  async update(tenant: TenantContext, input: UpdateSellerProfileInput, requestId: string): Promise<SellerProfileDto> {
    const profile = await this.load(tenant.organisationId);
    this.assertEditable(profile);

    const issues: ValidationIssue[] = [];
    const data: Prisma.SellerProfileUncheckedUpdateInput = {};
    const changed = new Set<string>();
    const set = <K extends keyof Prisma.SellerProfileUncheckedUpdateInput>(key: K, value: Prisma.SellerProfileUncheckedUpdateInput[K], current: unknown) => {
      if (value !== current) {
        data[key] = value;
        changed.add(key as string);
      }
    };

    const entityType = input.legalEntityType ?? profile.legalEntityType;
    const gstMode = input.gstMode ?? profile.gstMode;
    const stateCode = input.gstStateCode ?? profile.gstStateCode;

    if (input.legalName !== undefined) set('legalName', input.legalName, profile.legalName);
    if (input.tradeName !== undefined) set('tradeName', input.tradeName, profile.tradeName);
    if (input.legalEntityType !== undefined) set('legalEntityType', input.legalEntityType, profile.legalEntityType);
    if (input.gstMode !== undefined) set('gstMode', input.gstMode, profile.gstMode);
    if (input.gstStateCode !== undefined) set('gstStateCode', input.gstStateCode, profile.gstStateCode);
    if (input.gstEnrolmentId !== undefined) set('gstEnrolmentId', input.gstEnrolmentId, profile.gstEnrolmentId);
    if (input.udyamNumber !== undefined) set('udyamNumber', input.udyamNumber, profile.udyamNumber);
    if (input.authorisedSignatoryName !== undefined) set('authorisedSignatoryName', input.authorisedSignatoryName, profile.authorisedSignatoryName);
    if (input.authorisedSignatoryDesignation !== undefined) {
      set('authorisedSignatoryDesignation', input.authorisedSignatoryDesignation, profile.authorisedSignatoryDesignation);
    }
    if (input.contacts) {
      const c = input.contacts;
      set('supportEmail', c.supportEmail, profile.supportEmail);
      set('supportPhoneE164', c.supportPhoneE164, profile.supportPhoneE164);
      set('grievanceName', c.grievanceName, profile.grievanceName);
      set('grievanceDesignation', c.grievanceDesignation ?? null, profile.grievanceDesignation);
      set('grievanceEmail', c.grievanceEmail, profile.grievanceEmail);
      set('grievancePhoneE164', c.grievancePhoneE164, profile.grievancePhoneE164);
    }

    // PAN: write-only, encrypted; one organisation per PAN.
    let panHash = profile.panHash;
    if (input.pan !== undefined) {
      const pan = await this.panFields(input.pan, profile.organisationId);
      if (pan.hash !== profile.panHash) {
        Object.assign(data, pan.data);
        changed.add('pan');
        panHash = pan.hash;
      }
    }
    const holderType = input.pan ? input.pan.charAt(3) : profile.panHolderType;
    if (holderType && !(PAN_HOLDER_TYPES[entityType] ?? []).includes(holderType)) {
      issues.push(issue('PAN_HOLDER_TYPE_MISMATCH', input.pan ? 'pan' : 'legalEntityType', `A ${entityType} needs a PAN of holder type ${(PAN_HOLDER_TYPES[entityType] ?? []).join('/')}`));
    }
    if (input.signatoryPan !== undefined) {
      data.signatoryPanEnc = this.cipher.encrypt(input.signatoryPan, `signatory-pan:${profile.organisationId}`);
      changed.add('signatoryPan');
    }

    // GST mode, GSTIN (I-11: unregistered sellers have no GSTIN and sell intra-state only).
    if (gstMode === 'UNREGISTERED_ENROLLED') {
      if (profile.gstin !== null || input.gstin) set('gstin', null, profile.gstin);
    } else if (input.gstin !== undefined) {
      set('gstin', input.gstin, profile.gstin);
    }
    const gstin = gstMode === 'UNREGISTERED_ENROLLED' ? null : input.gstin !== undefined ? input.gstin : profile.gstin;
    if (gstin) issues.push(...(await this.gstinIssues(gstin, stateCode, panHash, profile.organisationId)));

    if (input.cinOrLlpin !== undefined) set('cinOrLlpin', input.cinOrLlpin, profile.cinOrLlpin);
    const cin = input.cinOrLlpin !== undefined ? input.cinOrLlpin : profile.cinOrLlpin;
    if (cin) issues.push(...cinIssues(cin, entityType));

    for (const [kind, address] of [
      ['REGISTERED', input.registeredAddress],
      ['PICKUP', input.pickupAddress],
      ['RETURN', input.returnAddress],
    ] as const) {
      if (address) issues.push(...(await this.addressIssues(kind, address)));
    }
    if (issues.length > 0) throw unprocessable('Some details need fixing.', { issues });

    const addressChanges = [input.registeredAddress, input.pickupAddress, input.returnAddress].some(Boolean);
    if (changed.size === 0 && !addressChanges) return toSellerProfileDto(profile);

    const material = ['legalName', 'gstin', 'gstMode', 'legalEntityType', 'pan', 'cinOrLlpin', 'authorisedSignatoryName', 'signatoryPan'].filter((field) =>
      changed.has(field),
    );
    if (input.registeredAddress) material.push('registeredAddress');
    const reopen = profile.verificationStatus === 'VERIFIED' && material.length > 0;

    try {
      await this.prisma.$transaction(async (tx) => {
        if (input.registeredAddress) data.registeredAddressId = await this.upsertAddress(tx, profile, 'REGISTERED', input.registeredAddress);
        if (input.pickupAddress) data.pickupAddressId = await this.upsertAddress(tx, profile, 'PICKUP', input.pickupAddress);
        if (input.returnAddress) data.returnAddressId = await this.upsertAddress(tx, profile, 'RETURN', input.returnAddress);
        if (reopen) {
          assertSellerVerificationTransition('VERIFIED', 'IN_REVIEW');
          data.verificationStatus = 'IN_REVIEW';
          data.submittedAt = new Date();
        }
        await tx.sellerProfile.update({ where: { id: profile.id }, data });
        if (reopen) {
          await this.cases.open(tx, {
            subjectType: 'SELLER_KYB',
            subjectId: profile.organisationId,
            organisationId: profile.organisationId,
            checklist: { trigger: 'MATERIAL_CHANGE', fields: material },
            priority: 1,
          });
        }
        await this.audit.record(tx, {
          actorId: tenant.userId,
          organisationId: profile.organisationId,
          action: reopen ? 'seller_profile.material_change' : 'seller_profile.updated',
          resourceType: 'SellerProfile',
          resourceId: profile.id,
          requestId,
          metadata: { fields: [...changed, ...(addressChanges ? ['addresses'] : [])], ...(reopen ? { reopenedFields: material } : {}) },
        });
      });
    } catch (error) {
      throw this.mapUniqueViolation(error);
    }
    return this.get(profile.organisationId);
  }

  // ---------------------------------------------------------------------------------------
  // POST /seller-profile/checks/:type
  // ---------------------------------------------------------------------------------------

  async runCheck(
    tenant: TenantContext,
    type: KycCheckRoute,
    body: PanCheckRequest | GstinCheckRequest | CinCheckRequest | UdyamCheckRequest | FssaiCheckRequest,
    requestId: string,
  ): Promise<KycCheckDto> {
    const profile = await this.load(tenant.organisationId);
    switch (type) {
      case 'pan': {
        const { pan, nameOnPan } = body as PanCheckRequest;
        if (!(PAN_HOLDER_TYPES[profile.legalEntityType] ?? []).includes(pan.charAt(3))) {
          throw unprocessable('This PAN does not match the business type.', {
            issues: [issue('PAN_HOLDER_TYPE_MISMATCH', 'pan', `A ${profile.legalEntityType} needs a PAN of holder type ${(PAN_HOLDER_TYPES[profile.legalEntityType] ?? []).join('/')}`)],
          });
        }
        const fields = await this.panFields(pan, profile.organisationId);
        if (fields.hash !== profile.panHash) {
          this.assertEditable(profile);
          await this.saveIdentifier(tenant, profile, fields.data, ['pan'], requestId);
        }
        const check = await this.kyc.run({
          organisationId: profile.organisationId,
          subjectType: 'SELLER_PROFILE',
          subjectId: profile.id,
          kind: 'PAN',
          payload: { pan, name: nameOnPan, legalName: profile.legalName ?? nameOnPan },
          subjectValue: pan,
        });
        return toKycCheckDto(check);
      }
      case 'gstin': {
        const { gstin } = body as GstinCheckRequest;
        if (profile.gstMode === 'UNREGISTERED_ENROLLED') {
          throw unprocessable('GST-unregistered sellers have no GSTIN. Change the GST mode first.', {
            issues: [issue('GST_MODE_UNREGISTERED', 'gstin', 'Switch gstMode to REGULAR or COMPOSITION')],
          });
        }
        const problems = await this.gstinIssues(gstin, profile.gstStateCode, profile.panHash, profile.organisationId);
        if (problems.length > 0) throw unprocessable('This GSTIN cannot be used.', { issues: problems });
        if (gstin !== profile.gstin) {
          this.assertEditable(profile);
          await this.saveIdentifier(tenant, profile, { gstin, ...(profile.gstMode ? {} : { gstMode: 'REGULAR' }) }, ['gstin'], requestId);
        }
        const check = await this.kyc.run({
          organisationId: profile.organisationId,
          subjectType: 'SELLER_PROFILE',
          subjectId: profile.id,
          kind: 'GSTIN',
          payload: { gstin, legalName: profile.legalName ?? '', gstMode: profile.gstMode ?? 'REGULAR' },
          subjectValue: gstin,
        });
        return toKycCheckDto(check);
      }
      case 'cin': {
        const { cinOrLlpin } = body as CinCheckRequest;
        const problems = cinIssues(cinOrLlpin, profile.legalEntityType);
        if (problems.length > 0) throw unprocessable('This CIN/LLPIN does not match the business type.', { issues: problems });
        if (cinOrLlpin !== profile.cinOrLlpin) {
          this.assertEditable(profile);
          await this.saveIdentifier(tenant, profile, { cinOrLlpin }, ['cinOrLlpin'], requestId);
        }
        const check = await this.kyc.run({
          organisationId: profile.organisationId,
          subjectType: 'SELLER_PROFILE',
          subjectId: profile.id,
          kind: 'CIN_LLPIN',
          payload: { cinOrLlpin, legalName: profile.legalName ?? '' },
          subjectValue: cinOrLlpin,
        });
        return toKycCheckDto(check);
      }
      case 'udyam': {
        const { udyamNumber } = body as UdyamCheckRequest;
        if (udyamNumber !== profile.udyamNumber) {
          this.assertEditable(profile);
          await this.saveIdentifier(tenant, profile, { udyamNumber }, ['udyamNumber'], requestId);
        }
        const check = await this.kyc.run({
          organisationId: profile.organisationId,
          subjectType: 'SELLER_PROFILE',
          subjectId: profile.id,
          kind: 'UDYAM',
          payload: { udyamNumber, legalName: profile.legalName ?? '' },
          subjectValue: udyamNumber,
        });
        return toKycCheckDto(check);
      }
      case 'fssai': {
        const { fssaiNumber } = body as FssaiCheckRequest;
        const licence = await this.prisma.complianceLicence.findFirst({
          where: { organisationId: profile.organisationId, licenceType: 'FSSAI', number: fssaiNumber },
        });
        const check = await this.kyc.run({
          organisationId: profile.organisationId,
          subjectType: licence ? 'LICENCE' : 'SELLER_PROFILE',
          subjectId: licence?.id ?? profile.id,
          kind: 'FSSAI',
          payload: { fssaiNumber, legalName: profile.legalName ?? '' },
          subjectValue: fssaiNumber,
        });
        return toKycCheckDto(check);
      }
    }
  }

  async listChecks(organisationId: string): Promise<KycCheckDto[]> {
    return (await this.kyc.list(organisationId)).map(toKycCheckDto);
  }

  // ---------------------------------------------------------------------------------------
  // Verification view and submission
  // ---------------------------------------------------------------------------------------

  async verification(organisationId: string): Promise<SellerVerificationDto> {
    const profile = await this.load(organisationId);
    const organisation = await this.prisma.organisation.findUniqueOrThrow({ where: { id: organisationId } });
    const [checklist, openCase, decided] = await Promise.all([
      this.checklist(profile),
      this.cases.openCase(this.prisma, 'SELLER_KYB', organisationId),
      this.cases.latestDecided(this.prisma, 'SELLER_KYB', organisationId),
    ]);
    return {
      organisationId,
      verificationStatus: profile.verificationStatus,
      tier: profile.tier,
      checklist,
      sellerVisibleNotes: decided?.sellerVisibleNotes ?? null,
      capabilities: sellerCapabilities({
        verificationStatus: profile.verificationStatus,
        organisationStatus: organisation.status,
        tier: profile.tier,
        maxLiveBatches: profile.maxLiveBatches,
        maxBatchTargetMinor: minorToNumber(profile.maxBatchTargetMinor),
        maxAdvanceBps: this.policy.maxAdvanceBps(profile.tier, profile.maxAdvanceBpsOverride),
      }),
      submittedAt: isoOrNull(profile.submittedAt),
      slaDueAt: isoOrNull(openCase?.slaDueAt),
    };
  }

  async submit(tenant: TenantContext, _input: SubmitSellerProfileInput, requestId: string): Promise<SellerVerificationDto> {
    if (tenant.role !== 'OWNER') throw forbidden('PERMISSION_DENIED', 'Only an owner can submit the business for verification.');
    const profile = await this.load(tenant.organisationId);
    const status = profile.verificationStatus as SellerVerificationStatus;
    if (status === 'REJECTED') {
      const rejected = await this.cases.latestDecided(this.prisma, 'SELLER_KYB', profile.organisationId);
      const blockers = sellerResubmissionBlockers({ status, rejectedAt: rejected?.decidedAt ?? null, now: new Date() });
      if (blockers.length > 0) throw invalidState('A rejected business can be resubmitted 30 days after the decision.', { blockers });
    } else if (status !== 'NOT_STARTED' && status !== 'CHANGES_REQUESTED') {
      throw invalidState(`The business cannot be submitted while ${status}.`, { status });
    }
    assertSellerVerificationTransition(status, 'SUBMITTED');

    const checklist = await this.checklist(profile);
    const blockers = submissionBlockers(checklist);
    if (blockers.length > 0) {
      throw unprocessable('Complete the checklist before submitting.', {
        issues: blockers.map((item) => issue(`CHECKLIST_${item.code}`, ['checklist', item.code], item.note ?? `${item.code} is ${item.status}`)),
        checklist,
      });
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.sellerProfile.updateMany({
        where: { id: profile.id, verificationStatus: status },
        data: { verificationStatus: 'SUBMITTED', submittedAt: now },
      });
      if (updated.count !== 1) throw invalidState('The profile changed while submitting. Reload and try again.');
      await this.cases.open(tx, {
        subjectType: 'SELLER_KYB',
        subjectId: profile.organisationId,
        organisationId: profile.organisationId,
        checklist: { items: checklist },
        now,
      });
      await this.outbox.append(tx, {
        eventType: 'seller.kyb_submitted',
        aggregateId: profile.organisationId,
        payload: { organisationId: profile.organisationId },
      });
      await this.audit.record(tx, {
        actorId: tenant.userId,
        organisationId: profile.organisationId,
        action: 'seller_profile.submitted',
        resourceType: 'SellerProfile',
        resourceId: profile.id,
        requestId,
        metadata: { from: status, warnings: checklist.filter((item) => item.status === 'WARNING').map((item) => item.code) },
      });
    });
    return this.verification(profile.organisationId);
  }

  async checklist(profile: ProfileWithAddresses) {
    const organisationId = profile.organisationId;
    const [organisation, licences, payout, linked, acceptances, decided] = await Promise.all([
      this.prisma.organisation.findUniqueOrThrow({ where: { id: organisationId }, include: { primaryCategory: true } }),
      this.prisma.complianceLicence.findMany({ where: { organisationId } }),
      this.prisma.payoutAccount.findFirst({ where: { organisationId, isPrimary: true } }),
      this.prisma.providerLinkedAccount.findFirst({ where: { organisationId, status: 'ACTIVATED' } }),
      this.prisma.agreementAcceptance.findMany({ where: { organisationId } }),
      this.cases.latestDecided(this.prisma, 'SELLER_KYB', organisationId),
    ]);
    const pan = profile.panEnc ? this.cipher.decrypt(profile.panEnc, `pan:${organisationId}`) : null;
    const [panCheck, gstinCheck, cinCheck] = await Promise.all([
      this.kyc.latestFor(organisationId, 'PAN', pan),
      this.kyc.latestFor(organisationId, 'GSTIN', profile.gstin),
      this.kyc.latestFor(organisationId, 'CIN_LLPIN', profile.cinOrLlpin),
    ]);
    const licenceChecks = await Promise.all(licences.map((licence) => (licence.licenceType === 'FSSAI' ? this.kyc.latestFor(organisationId, 'FSSAI', licence.number) : null)));

    const ownerIds = new Set(
      (await this.prisma.membership.findMany({ where: { organisationId, role: 'OWNER', status: 'ACTIVE' }, select: { userId: true } })).map((m) => m.userId),
    );
    const accepted = new Set(
      acceptances
        .filter((a) => ownerIds.has(a.userId) && CURRENT_SELLER_AGREEMENT_VERSIONS[a.documentCode as keyof typeof CURRENT_SELLER_AGREEMENT_VERSIONS] === a.documentVersion)
        .map((a) => a.documentCode),
    );

    const schemaId = organisation.primaryCategory?.complianceSchemaId as ComplianceSchemaId | null | undefined;
    const required = new Set<string>(organisation.primaryCategory?.requiredLicenceTypes ?? []);
    if (schemaId && COMPLIANCE_SCHEMAS[schemaId]) for (const type of COMPLIANCE_SCHEMAS[schemaId].requiredLicenceTypes) required.add(type);

    const asCheck = (check: { status: string; nameMatchScore: number | null } | null): ChecklistCheck | null =>
      check ? { status: check.status as ChecklistCheck['status'], nameMatchScore: check.nameMatchScore } : null;
    const reviewerNotes = extractReviewerNotes(decided?.checklist);

    return buildVerificationChecklist({
      now: new Date(),
      verificationStatus: profile.verificationStatus,
      legalEntityType: profile.legalEntityType,
      panSet: Boolean(profile.panHash),
      panCheck: asCheck(panCheck),
      gstMode: profile.gstMode,
      gstin: profile.gstin,
      gstEnrolmentId: profile.gstEnrolmentId,
      gstStateCode: profile.gstStateCode,
      gstinCheck: asCheck(gstinCheck),
      cinOrLlpin: profile.cinOrLlpin,
      cinCheck: asCheck(cinCheck),
      addresses: {
        registered: Boolean(profile.registeredAddress),
        pickup: Boolean(profile.pickupAddress),
        returnAddress: Boolean(profile.returnAddress),
        pickupStateCode: profile.pickupAddress?.stateCode ?? null,
      },
      contacts: {
        supportEmail: Boolean(profile.supportEmail),
        supportPhone: Boolean(profile.supportPhoneE164),
        grievanceName: Boolean(profile.grievanceName),
        grievanceEmail: Boolean(profile.grievanceEmail),
        grievancePhone: Boolean(profile.grievancePhoneE164),
      },
      requiredLicenceTypes: [...required],
      licences: licences.map((licence, index) => ({
        licenceType: licence.licenceType,
        number: licence.number,
        verificationStatus: licence.verificationStatus,
        validUntil: licence.validUntil,
        checkStatus: (licenceChecks[index]?.status as ChecklistCheck['status'] | undefined) ?? null,
      })),
      primaryPayoutAccountStatus: payout?.status ?? null,
      linkedAccountActivated: Boolean(linked),
      agreementsAcceptedByOwner: accepted,
      reviewerNotes,
    });
  }

  // ---------------------------------------------------------------------------------------
  // Admin decisions (called by the moderation module inside its transaction)
  // ---------------------------------------------------------------------------------------

  /** Case assignment: SUBMITTED → IN_REVIEW. */
  async markInReview(tx: PrismaTx, organisationId: string): Promise<void> {
    const profile = await tx.sellerProfile.findUnique({ where: { organisationId }, select: { verificationStatus: true } });
    if (profile?.verificationStatus === 'SUBMITTED') {
      assertSellerVerificationTransition('SUBMITTED', 'IN_REVIEW');
      await tx.sellerProfile.update({ where: { organisationId }, data: { verificationStatus: 'IN_REVIEW' } });
    }
  }

  async applyDecision(tx: PrismaTx, input: KybDecisionInput): Promise<{ from: string; to: string }> {
    await this.markInReview(tx, input.organisationId);
    const profile = await tx.sellerProfile.findUniqueOrThrow({ where: { organisationId: input.organisationId } });
    const from = profile.verificationStatus as SellerVerificationStatus;
    const to: SellerVerificationStatus =
      input.decision === 'APPROVE' ? 'VERIFIED' : input.decision === 'REQUEST_CHANGES' ? 'CHANGES_REQUESTED' : 'REJECTED';
    assertSellerVerificationTransition(from, to);

    if (to === 'VERIFIED') {
      const caps = this.policy.tierCaps(profile.tier as SellerTier);
      await tx.sellerProfile.update({
        where: { id: profile.id },
        data: {
          verificationStatus: 'VERIFIED',
          verifiedAt: input.now,
          verifiedById: input.actorId,
          // Keep admin-raised caps; otherwise apply the tier defaults from config.
          maxLiveBatches: Math.max(profile.maxLiveBatches, caps.maxLiveBatches),
          maxBatchTargetMinor: profile.maxBatchTargetMinor > caps.maxBatchTargetMinor ? profile.maxBatchTargetMinor : caps.maxBatchTargetMinor,
        },
      });
      await tx.complianceLicence.updateMany({
        where: { organisationId: input.organisationId, verificationStatus: 'PENDING' },
        data: { verificationStatus: 'VERIFIED' },
      });
      await tx.kybDocument.updateMany({
        where: { organisationId: input.organisationId, status: 'PENDING' },
        data: { status: 'ACCEPTED', reviewedById: input.actorId, reviewedAt: input.now },
      });
      await this.outbox.append(tx, { eventType: 'seller.verified', aggregateId: input.organisationId, payload: { organisationId: input.organisationId } });
    } else {
      await tx.sellerProfile.update({ where: { id: profile.id }, data: { verificationStatus: to } });
      if (to === 'CHANGES_REQUESTED') {
        await this.outbox.append(tx, {
          eventType: 'seller.verification_changes_requested',
          aggregateId: input.organisationId,
          payload: { organisationId: input.organisationId },
        });
      }
    }
    return { from, to };
  }

  // ---------------------------------------------------------------------------------------
  // helpers
  // ---------------------------------------------------------------------------------------

  private assertEditable(profile: SellerProfile): void {
    if (EDIT_LOCKED.has(profile.verificationStatus)) {
      throw invalidState(
        profile.verificationStatus === 'SUBMITTED' || profile.verificationStatus === 'IN_REVIEW'
          ? 'The business is being reviewed. You can edit it again once the review is done.'
          : 'This business is suspended and cannot be edited.',
        { status: profile.verificationStatus },
      );
    }
  }

  private async panFields(pan: string, organisationId: string) {
    const hash = this.hasher.hash(`pan:${pan}`);
    const other = await this.prisma.sellerProfile.findFirst({ where: { panHash: hash, organisationId: { not: organisationId } }, select: { id: true } });
    if (other) throw conflict('This PAN is already registered to another business on HunchLabs.', { reason: 'PAN_ALREADY_REGISTERED', field: 'pan' });
    return {
      hash,
      data: {
        panEnc: this.cipher.encrypt(pan, `pan:${organisationId}`),
        panHash: hash,
        panLast4: pan.slice(-4),
        panHolderType: pan.charAt(3),
      } satisfies Prisma.SellerProfileUncheckedUpdateInput,
    };
  }

  private async gstinIssues(gstin: string, stateCode: string, panHash: string | null, organisationId: string): Promise<ValidationIssue[]> {
    const issues: ValidationIssue[] = [];
    if (gstinStateCode(gstin) !== stateCode) {
      issues.push(issue('GSTIN_STATE_MISMATCH', 'gstin', `The GSTIN is registered in ${gstinStateCode(gstin) ?? 'another state'}, not ${stateCode}`));
    }
    if (panHash && this.hasher.hash(`pan:${gstinPan(gstin)}`) !== panHash) {
      issues.push(issue('GSTIN_PAN_MISMATCH', 'gstin', 'The GSTIN belongs to a different PAN'));
    }
    const other = await this.prisma.sellerProfile.findFirst({ where: { gstin, organisationId: { not: organisationId } }, select: { id: true } });
    if (other) issues.push(issue('GSTIN_ALREADY_REGISTERED', 'gstin', 'This GSTIN is registered to another business on HunchLabs'));
    return issues;
  }

  private async addressIssues(kind: string, address: OrganisationAddressInput): Promise<ValidationIssue[]> {
    const entry = await this.prisma.pincodeDirectory.findUnique({ where: { pincode: address.pincode } });
    const path = `${kind.toLowerCase()}Address`;
    if (entry && entry.stateCode !== address.stateCode) {
      return [issue('PINCODE_STATE_MISMATCH', [path, 'pincode'], `PIN ${address.pincode} is in ${entry.stateCode}, not ${address.stateCode}`)];
    }
    if (entry && kind === 'PICKUP' && entry.deliveryStatus !== 'DELIVERY') {
      return [issue('NON_DELIVERY_PINCODE', [path, 'pincode'], 'Couriers do not pick up from this PIN code')];
    }
    return [];
  }

  private async upsertAddress(tx: PrismaTx, profile: ProfileWithAddresses, kind: 'REGISTERED' | 'PICKUP' | 'RETURN', input: OrganisationAddressInput): Promise<string> {
    const current: OrganisationAddress | null =
      kind === 'REGISTERED' ? profile.registeredAddress : kind === 'PICKUP' ? profile.pickupAddress : profile.returnAddress;
    const fields = {
      line1: input.line1,
      line2: input.line2 ?? null,
      city: input.city,
      district: input.district ?? null,
      stateCode: input.stateCode,
      pincode: input.pincode,
      verifiedFrom: 'MANUAL',
    };
    // Addresses are shared rows only when the seller re-uses one; update in place when it is this slot's own.
    const sharedWithOtherSlot =
      current !== null &&
      [profile.registeredAddressId, profile.pickupAddressId, profile.returnAddressId].filter((id) => id === current.id).length > 1;
    if (current && !sharedWithOtherSlot) {
      await tx.organisationAddress.update({ where: { id: current.id }, data: fields });
      return current.id;
    }
    const created = await tx.organisationAddress.create({ data: { organisationId: profile.organisationId, kind, ...fields } });
    return created.id;
  }

  /** Saves an identifier entered through a check endpoint (same material-change rules as PATCH). */
  private async saveIdentifier(
    tenant: TenantContext,
    profile: ProfileWithAddresses,
    data: Prisma.SellerProfileUncheckedUpdateInput,
    fields: string[],
    requestId: string,
  ): Promise<void> {
    const reopen = profile.verificationStatus === 'VERIFIED';
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.sellerProfile.update({
          where: { id: profile.id },
          data: { ...data, ...(reopen ? { verificationStatus: 'IN_REVIEW', submittedAt: new Date() } : {}) },
        });
        if (reopen) {
          await this.cases.open(tx, {
            subjectType: 'SELLER_KYB',
            subjectId: profile.organisationId,
            organisationId: profile.organisationId,
            checklist: { trigger: 'MATERIAL_CHANGE', fields },
            priority: 1,
          });
        }
        await this.audit.record(tx, {
          actorId: tenant.userId,
          organisationId: profile.organisationId,
          action: reopen ? 'seller_profile.material_change' : 'seller_profile.updated',
          resourceType: 'SellerProfile',
          resourceId: profile.id,
          requestId,
          metadata: { fields },
        });
      });
    } catch (error) {
      throw this.mapUniqueViolation(error);
    }
  }

  private mapUniqueViolation(error: unknown): unknown {
    if (isUniqueViolation(error, 'pan_hash') || isUniqueViolation(error, 'panHash')) {
      return conflict('This PAN is already registered to another business on HunchLabs.', { reason: 'PAN_ALREADY_REGISTERED', field: 'pan' });
    }
    if (isUniqueViolation(error, 'gstin')) {
      return conflict('This GSTIN is registered to another business on HunchLabs.', { reason: 'GSTIN_ALREADY_REGISTERED', field: 'gstin' });
    }
    return error;
  }
}

function cinIssues(cinOrLlpin: string, entityType: string): ValidationIssue[] {
  const isLlpin = /^[A-Z]{3}-\d{4}$/.test(cinOrLlpin);
  if (entityType === 'LLP' && !isLlpin) return [issue('LLPIN_REQUIRED', 'cinOrLlpin', 'An LLP needs an LLPIN (AAA-0000)')];
  if (COMPANY_TYPES.has(entityType) && isLlpin) return [issue('CIN_REQUIRED', 'cinOrLlpin', 'A company needs a 21-character CIN')];
  if (entityType !== 'LLP' && !COMPANY_TYPES.has(entityType)) {
    return [issue('CIN_NOT_APPLICABLE', 'cinOrLlpin', 'Only companies and LLPs have a CIN/LLPIN')];
  }
  return [];
}

/** Reviewer checklist notes (`{code, result, note}`) from the last decision, keyed by seller checklist code. */
function extractReviewerNotes(checklist: unknown): Partial<Record<VerificationChecklistItemCode, string>> {
  const notes: Partial<Record<VerificationChecklistItemCode, string>> = {};
  const items = Array.isArray(checklist) ? checklist : Array.isArray((checklist as { items?: unknown })?.items) ? (checklist as { items: unknown[] }).items : [];
  for (const item of items) {
    const entry = item as { code?: unknown; note?: unknown; result?: unknown };
    if (typeof entry.code === 'string' && typeof entry.note === 'string' && entry.result !== undefined) {
      notes[entry.code as VerificationChecklistItemCode] = entry.note;
    }
  }
  return notes;
}


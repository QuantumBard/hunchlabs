import type {
  SellerAgreementCode,
  SellerCapabilities,
  VerificationChecklistItem,
  VerificationChecklistItemCode,
} from '@hunchlabs/contracts';
import type { SellerTier } from '@hunchlabs/domain';

import { NAME_MATCH_PASS, NAME_MATCH_REVIEW } from '../kyc/mock-kyc.provider';

/**
 * Seller agreement versions currently in force (Plan 02 §3.1 step 6). Bumping a version makes
 * sellers re-accept before their next submission.
 */
export const CURRENT_SELLER_AGREEMENT_VERSIONS: Readonly<Record<SellerAgreementCode, string>> = {
  SELLER_AGREEMENT: '2026-12-01',
  SELLER_UNDERTAKING_RULE_6: '2026-12-01',
  PA_LINKED_ACCOUNT_TERMS: '2026-12-01',
};

const COMPANY_TYPES = new Set(['LLP', 'PRIVATE_LIMITED', 'ONE_PERSON_COMPANY', 'PUBLIC_LIMITED']);
const LICENCE_VALIDITY_WARNING_DAYS = 90;

export type CheckStatus = 'PENDING' | 'PASSED' | 'FAILED' | 'MISMATCH' | 'ERROR';

export interface ChecklistCheck {
  status: CheckStatus;
  nameMatchScore: number | null;
}

export interface ChecklistFacts {
  now: Date;
  verificationStatus: string;
  legalEntityType: string;
  panSet: boolean;
  /** Latest PAN check for the PAN currently on file (null when none). */
  panCheck: ChecklistCheck | null;
  gstMode: string | null;
  gstin: string | null;
  gstEnrolmentId: string | null;
  gstStateCode: string;
  gstinCheck: ChecklistCheck | null;
  cinOrLlpin: string | null;
  cinCheck: ChecklistCheck | null;
  addresses: { registered: boolean; pickup: boolean; returnAddress: boolean; pickupStateCode: string | null };
  contacts: { supportEmail: boolean; supportPhone: boolean; grievanceName: boolean; grievanceEmail: boolean; grievancePhone: boolean };
  requiredLicenceTypes: readonly string[];
  licences: ReadonlyArray<{ licenceType: string; number: string; verificationStatus: string; validUntil: Date | null; checkStatus: CheckStatus | null }>;
  primaryPayoutAccountStatus: string | null;
  linkedAccountActivated: boolean;
  /** Agreement codes accepted at the current version by an OWNER. */
  agreementsAcceptedByOwner: ReadonlySet<string>;
  /** Reviewer notes keyed by checklist code (from the last decided KYB case). */
  reviewerNotes?: Partial<Record<VerificationChecklistItemCode, string>>;
}

type ItemStatus = VerificationChecklistItem['status'];

function fromCheck(check: ChecklistCheck | null): { status: ItemStatus; note: string | null } {
  if (!check) return { status: 'NOT_STARTED', note: null };
  switch (check.status) {
    case 'PASSED':
      return { status: 'PASSED', note: null };
    case 'MISMATCH': {
      const score = check.nameMatchScore ?? 0;
      if (score >= NAME_MATCH_REVIEW && score < NAME_MATCH_PASS) {
        return { status: 'WARNING', note: `Name match ${score}/100: a reviewer will check the documents.` };
      }
      return { status: 'FAILED', note: `Name match ${score}/100: the name must match the registration exactly.` };
    }
    case 'FAILED':
      return { status: 'FAILED', note: 'The registry did not confirm this number.' };
    case 'ERROR':
    case 'PENDING':
      return { status: 'PENDING', note: 'Verification is pending; try again shortly.' };
  }
}

/** Builds the 9-item checklist of Plan 02 §3.5 (pure). */
export function buildVerificationChecklist(facts: ChecklistFacts): VerificationChecklistItem[] {
  const items: VerificationChecklistItem[] = [];
  const push = (code: VerificationChecklistItemCode, status: ItemStatus, note: string | null) =>
    items.push({ code, status, note: facts.reviewerNotes?.[code] ?? note });

  // 1. PAN
  const pan = facts.panSet ? fromCheck(facts.panCheck) : { status: 'NOT_STARTED' as const, note: null };
  push('PAN_VERIFIED', pan.status, pan.note);

  // 2. GSTIN or enrolment
  if (facts.gstMode === 'UNREGISTERED_ENROLLED') {
    const pickupOk = !facts.addresses.pickupStateCode || facts.addresses.pickupStateCode === facts.gstStateCode;
    if (!facts.gstEnrolmentId) push('GST_OR_ENROLMENT', 'NOT_STARTED', 'Add your GST enrolment ID.');
    else if (!pickupOk) push('GST_OR_ENROLMENT', 'FAILED', 'Unregistered sellers must ship from their home state.');
    else push('GST_OR_ENROLMENT', 'PENDING', 'Enrolment ID is checked by a reviewer.');
  } else if (facts.gstMode === 'REGULAR' || facts.gstMode === 'COMPOSITION') {
    if (!facts.gstin) {
      push('GST_OR_ENROLMENT', 'NOT_STARTED', null);
    } else {
      const gst = fromCheck(facts.gstinCheck);
      const stateMismatch = facts.addresses.pickupStateCode !== null && facts.addresses.pickupStateCode !== facts.gstStateCode;
      if (gst.status === 'PASSED' && stateMismatch) {
        push('GST_OR_ENROLMENT', 'WARNING', 'The pickup address is outside the GSTIN state.');
      } else {
        push('GST_OR_ENROLMENT', gst.status, gst.note);
      }
    }
  } else {
    push('GST_OR_ENROLMENT', 'NOT_STARTED', null);
  }

  // 3. CIN / LLPIN
  if (!COMPANY_TYPES.has(facts.legalEntityType)) push('CIN_LLPIN_ACTIVE', 'NOT_APPLICABLE', null);
  else if (!facts.cinOrLlpin) push('CIN_LLPIN_ACTIVE', 'NOT_STARTED', null);
  else {
    const cin = fromCheck(facts.cinCheck);
    push('CIN_LLPIN_ACTIVE', cin.status, cin.note);
  }

  // 4. Addresses
  const { registered, pickup, returnAddress } = facts.addresses;
  push(
    'ADDRESSES_COMPLETE',
    registered && pickup && returnAddress ? 'PASSED' : 'NOT_STARTED',
    registered && pickup && returnAddress ? null : 'Add registered, pickup and return addresses.',
  );

  // 5. Contacts
  const contactsComplete = Object.values(facts.contacts).every(Boolean);
  push('SUPPORT_GRIEVANCE_CONTACTS', contactsComplete ? 'PASSED' : 'NOT_STARTED', contactsComplete ? null : 'Add support and grievance contacts.');

  // 6. Category licences
  if (facts.requiredLicenceTypes.length === 0) {
    push('CATEGORY_LICENCES', 'NOT_APPLICABLE', null);
  } else {
    let status: ItemStatus = 'PASSED';
    let note: string | null = null;
    for (const type of facts.requiredLicenceTypes) {
      const candidates = facts.licences.filter((licence) => licence.licenceType === type);
      const usable = candidates.filter((licence) => licence.verificationStatus === 'VERIFIED' || licence.verificationStatus === 'PENDING');
      if (candidates.length === 0) {
        status = 'NOT_STARTED';
        note = `Add your ${type} licence.`;
        break;
      }
      if (usable.length === 0 || usable.every((licence) => licence.checkStatus === 'FAILED')) {
        status = 'FAILED';
        note = `Your ${type} licence was rejected or has expired.`;
        break;
      }
      const best = usable.find((licence) => licence.verificationStatus === 'VERIFIED' || licence.checkStatus === 'PASSED') ?? usable[0]!;
      const warnBefore = new Date(facts.now.getTime() + LICENCE_VALIDITY_WARNING_DAYS * 86_400_000);
      if (best.validUntil && best.validUntil < warnBefore) {
        status = 'WARNING';
        note = `Your ${type} licence expires within ${LICENCE_VALIDITY_WARNING_DAYS} days.`;
      } else if (best.verificationStatus !== 'VERIFIED' && best.checkStatus !== 'PASSED' && status === 'PASSED') {
        status = 'PENDING';
        note = 'A reviewer will check the licence certificate.';
      }
    }
    push('CATEGORY_LICENCES', status, note);
  }

  // 7. Payout account
  switch (facts.primaryPayoutAccountStatus) {
    case 'VERIFIED':
      push(
        'PAYOUT_ACCOUNT_VERIFIED',
        facts.linkedAccountActivated ? 'PASSED' : 'PENDING',
        facts.linkedAccountActivated ? null : 'Bank account verified; payment account activation is pending.',
      );
      break;
    case 'NAME_MISMATCH_REVIEW':
      push('PAYOUT_ACCOUNT_VERIFIED', 'WARNING', 'The account holder name differs from the legal name; a reviewer will check it.');
      break;
    case 'FAILED':
    case 'DISABLED':
      push('PAYOUT_ACCOUNT_VERIFIED', 'FAILED', 'Add a bank account that passes verification.');
      break;
    case 'PENDING_VERIFICATION':
      push('PAYOUT_ACCOUNT_VERIFIED', 'PENDING', null);
      break;
    default:
      push('PAYOUT_ACCOUNT_VERIFIED', 'NOT_STARTED', null);
  }

  // 8. Agreements
  const allAccepted = (Object.keys(CURRENT_SELLER_AGREEMENT_VERSIONS) as SellerAgreementCode[]).every((code) =>
    facts.agreementsAcceptedByOwner.has(code),
  );
  push('AGREEMENTS_ACCEPTED', allAccepted ? 'PASSED' : 'NOT_STARTED', allAccepted ? null : 'An owner must accept the current agreements.');

  // 9. Sanctions screening: manual during review in the MVP.
  push(
    'SANCTIONS_SCREENING',
    facts.verificationStatus === 'VERIFIED' ? 'PASSED' : 'PENDING',
    facts.verificationStatus === 'VERIFIED' ? null : 'Checked by HunchLabs during review.',
  );
  return items;
}

/** Items that stop a submission (Plan 02 §3.1 step 7). WARNING/PENDING go to manual review. */
export function submissionBlockers(checklist: readonly VerificationChecklistItem[]): VerificationChecklistItem[] {
  return checklist.filter((item) => item.code !== 'SANCTIONS_SCREENING' && (item.status === 'NOT_STARTED' || item.status === 'FAILED'));
}

/** Capabilities matrix (Plan 02 §3.6); caps come from the profile (env defaults at verification). */
export function sellerCapabilities(input: {
  verificationStatus: string;
  organisationStatus: string;
  tier: SellerTier;
  maxLiveBatches: number;
  maxBatchTargetMinor: number;
  maxAdvanceBps: number;
}): SellerCapabilities {
  const active = input.organisationStatus === 'ACTIVE';
  const verified = active && input.verificationStatus === 'VERIFIED';
  const drafting = active && input.verificationStatus !== 'OFFBOARDED' && input.verificationStatus !== 'SUSPENDED';
  return {
    canInviteTeam: drafting,
    canCreateProducts: drafting,
    canSubmitProducts: drafting && input.verificationStatus !== 'REJECTED',
    canSubmitBatches: drafting && input.verificationStatus !== 'REJECTED',
    canPreviewBuyerPage: drafting,
    canPublishBatches: verified,
    brandPageIndexed: verified,
    maxLiveBatches: input.maxLiveBatches,
    maxBatchTargetMinor: input.maxBatchTargetMinor,
    maxAdvanceBps: input.maxAdvanceBps,
  };
}

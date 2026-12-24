import { describe, expect, it } from 'vitest';

import { sanitiseSummary } from '../../../src/modules/sellers/kyc/kyc-checks.service';
import { MockKycProvider, mockNameMatchScore } from '../../../src/modules/sellers/kyc/mock-kyc.provider';
import { parseSetuCredentials, tokenSimilarityScore } from '../../../src/modules/sellers/kyc/setu-kyc.provider';
import { staticSlugVerdict } from '../../../src/modules/sellers/services/organisations.service';
import { payoutStatusFor } from '../../../src/modules/sellers/services/payout-accounts.service';
import {
  batchLimitsFromEnv,
  feeScheduleFromEnv,
  releasePolicyConfigFromEnv,
  tierCapsFromEnv,
} from '../../../src/modules/sellers/services/seller-policy.service';
import {
  buildVerificationChecklist,
  type ChecklistFacts,
  CURRENT_SELLER_AGREEMENT_VERSIONS,
  sellerCapabilities,
  submissionBlockers,
} from '../../../src/modules/sellers/services/verification-checklist';
import { FieldCipher } from '../../../src/modules/sellers/shared/field-cipher';
import { endOfIstDay, startOfNextIstDay } from '../../../src/modules/sellers/shared/values';

type PolicyEnv = Parameters<typeof tierCapsFromEnv>[0];

const POLICY_ENV: PolicyEnv = {
  SELLER_CAP_NEW_MINOR: 15_000_000n,
  SELLER_CAP_ESTABLISHED_MINOR: 50_000_000n,
  SELLER_CAP_TRUSTED_MINOR: 200_000_000n,
  SELLER_MAX_LIVE_BATCHES_NEW: 1,
  SELLER_MAX_LIVE_BATCHES_ESTABLISHED: 3,
  SELLER_MAX_LIVE_BATCHES_TRUSTED: 10,
  RELEASE_MAX_ADVANCE_BPS_NEW: 0,
  RELEASE_MAX_ADVANCE_BPS_ESTABLISHED: 3000,
  RELEASE_MAX_ADVANCE_BPS_TRUSTED: 7000,
  RELEASE_HOLDBACK_BPS: 1000,
  BUYER_PROTECTION_CAP_MINOR: 500_000n,
  ADVANCE_BATCH_MAX_PREORDER_MINOR: 1_000_000n,
  PLATFORM_COMMISSION_BPS: 800,
  GST_ON_PLATFORM_FEE_BPS: 1800,
  TCS_RATE_BPS: 50,
  TDS_RATE_BPS: 10,
  HOLDING_PLANNED_MAX_DAYS: 90,
  HOLDING_HARD_MAX_DAYS: 120,
  DELAY_FIRST_MAX_DAYS: 21,
  PAYOUT_ACCOUNT_COOLING_OFF_HOURS: 72,
};

const ALL_AGREEMENTS = new Set(Object.keys(CURRENT_SELLER_AGREEMENT_VERSIONS));
const PASSED = { status: 'PASSED' as const, nameMatchScore: 100 };

function facts(overrides: Partial<ChecklistFacts> = {}): ChecklistFacts {
  return {
    now: new Date('2026-12-24T10:00:00Z'),
    verificationStatus: 'NOT_STARTED',
    legalEntityType: 'SOLE_PROPRIETORSHIP',
    panSet: true,
    panCheck: PASSED,
    gstMode: 'REGULAR',
    gstin: '29ABCPE1234F1Z5',
    gstEnrolmentId: null,
    gstStateCode: 'KA',
    gstinCheck: PASSED,
    cinOrLlpin: null,
    cinCheck: null,
    addresses: { registered: true, pickup: true, returnAddress: true, pickupStateCode: 'KA' },
    contacts: { supportEmail: true, supportPhone: true, grievanceName: true, grievanceEmail: true, grievancePhone: true },
    requiredLicenceTypes: [],
    licences: [],
    primaryPayoutAccountStatus: 'VERIFIED',
    linkedAccountActivated: true,
    agreementsAcceptedByOwner: ALL_AGREEMENTS,
    ...overrides,
  };
}

const statusOf = (items: ReturnType<typeof buildVerificationChecklist>, code: string) => items.find((item) => item.code === code)?.status;

describe('mock KYC provider (deterministic)', () => {
  const kyc = new MockKycProvider();

  it('maps PAN digits and names to fixed outcomes', async () => {
    expect((await kyc.verify({ kind: 'PAN', payload: { pan: 'ABCPE1234F', name: 'Asha Kumar' } })).status).toBe('PASSED');
    expect((await kyc.verify({ kind: 'PAN', payload: { pan: 'ABCPE0000F', name: 'Asha Kumar' } })).status).toBe('FAILED');
    expect((await kyc.verify({ kind: 'PAN', payload: { pan: 'ABCPE9999F', name: 'Asha Kumar' } })).status).toBe('ERROR');
    const mismatch = await kyc.verify({ kind: 'PAN', payload: { pan: 'ABCPE1234F', name: 'MISMATCH Traders' } });
    expect(mismatch).toMatchObject({ status: 'MISMATCH', nameMatchScore: 40 });
    expect(mockNameMatchScore('partial match')).toBe(72);
  });

  it('fails cancelled GSTINs and bad bank accounts, and is repeatable', async () => {
    expect((await kyc.verify({ kind: 'GSTIN', payload: { gstin: '29ABCPE1234F9Z5' } })).status).toBe('FAILED');
    expect((await kyc.verify({ kind: 'BANK_ACCOUNT', payload: { accountNumber: '123456780000', ifsc: 'HDFC0001234', name: 'A' } })).status).toBe('FAILED');
    expect((await kyc.verify({ kind: 'BANK_ACCOUNT', payload: { accountNumber: '123456789999', ifsc: 'HDFC0001234', name: 'A' } })).status).toBe('ERROR');
    const first = await kyc.verify({ kind: 'PAN', payload: { pan: 'ABCPE1234F', name: 'Asha' } });
    const second = await kyc.verify({ kind: 'PAN', payload: { pan: 'ABCPE1234F', name: 'Asha' } });
    expect(first.providerRef).toBe(second.providerRef);
    expect(JSON.stringify(first.summary)).not.toContain('ABCPE1234F');
  });

  it('never stores raw identifiers in check summaries', () => {
    expect(
      sanitiseSummary({ pan: 'ABCPE1234F', gstin: '29ABCPE1234F1Z5', account: '123456789012', status: 'VALID', score: 91, nested: { x: 1 }, subjectRef: 'x' }),
    ).toEqual({ pan: '[redacted]', gstin: '[redacted]', account: '[redacted]', status: 'VALID', score: 91 });
  });

  it('parses Setu credentials and scores names order-insensitively', () => {
    expect(parseSetuCredentials('id:secret:instance')).toEqual({ clientId: 'id', clientSecret: 'secret', productInstanceId: 'instance' });
    expect(parseSetuCredentials('id:secret')).toBeNull();
    expect(parseSetuCredentials(undefined)).toBeNull();
    expect(tokenSimilarityScore('Kumar Asha', 'ASHA KUMAR')).toBe(100);
    expect(tokenSimilarityScore('Clayworks Pvt Ltd', 'CLAYWORKS PRIVATE LIMITED')).toBe(100);
    expect(tokenSimilarityScore('Asha Kumar', 'Ravi Kumar')).toBe(50);
  });
});

describe('payout account status from penny drop', () => {
  it('auto-verifies only at name match ≥ 85 and routes 60–84 to review', () => {
    expect(payoutStatusFor({ status: 'PASSED', nameMatchScore: 100 })).toBe('VERIFIED');
    expect(payoutStatusFor({ status: 'PASSED', nameMatchScore: 80 })).toBe('NAME_MISMATCH_REVIEW');
    expect(payoutStatusFor({ status: 'MISMATCH', nameMatchScore: 72 })).toBe('NAME_MISMATCH_REVIEW');
    expect(payoutStatusFor({ status: 'MISMATCH', nameMatchScore: 40 })).toBe('FAILED');
    expect(payoutStatusFor({ status: 'FAILED', nameMatchScore: null })).toBe('FAILED');
    expect(payoutStatusFor({ status: 'ERROR', nameMatchScore: null })).toBe('PENDING_VERIFICATION');
  });
});

describe('brand slug rules', () => {
  it('rejects invalid, reserved and deny-listed slugs', () => {
    expect(staticSlugVerdict('clayworks-studio')).toEqual({ available: true, reason: null });
    expect(staticSlugVerdict('admin').reason).toBe('RESERVED');
    expect(staticSlugVerdict('Bad Slug!').reason).toBe('INVALID');
    expect(staticSlugVerdict('amazon-deals').reason).toBe('DENY_LISTED');
    expect(staticSlugVerdict('hunchlabs-shop').reason).toBe('DENY_LISTED');
  });
});

describe('KYB verification checklist', () => {
  it('passes a complete sole proprietor and blocks nothing', () => {
    const items = buildVerificationChecklist(facts());
    expect(items).toHaveLength(9);
    expect(statusOf(items, 'CIN_LLPIN_ACTIVE')).toBe('NOT_APPLICABLE');
    expect(statusOf(items, 'SANCTIONS_SCREENING')).toBe('PENDING');
    expect(submissionBlockers(items)).toEqual([]);
  });

  it('blocks missing PAN checks, agreements and contacts', () => {
    const items = buildVerificationChecklist(
      facts({
        panCheck: null,
        agreementsAcceptedByOwner: new Set(['SELLER_AGREEMENT']),
        contacts: { supportEmail: true, supportPhone: true, grievanceName: false, grievanceEmail: true, grievancePhone: true },
      }),
    );
    expect(submissionBlockers(items).map((item) => item.code)).toEqual(['PAN_VERIFIED', 'SUPPORT_GRIEVANCE_CONTACTS', 'AGREEMENTS_ACCEPTED']);
  });

  it('sends partial name matches to manual review instead of blocking', () => {
    const items = buildVerificationChecklist(facts({ panCheck: { status: 'MISMATCH', nameMatchScore: 72 } }));
    expect(statusOf(items, 'PAN_VERIFIED')).toBe('WARNING');
    expect(submissionBlockers(items)).toEqual([]);
    const rejected = buildVerificationChecklist(facts({ panCheck: { status: 'MISMATCH', nameMatchScore: 40 } }));
    expect(statusOf(rejected, 'PAN_VERIFIED')).toBe('FAILED');
  });

  it('keeps unregistered sellers in their home state', () => {
    const out = buildVerificationChecklist(
      facts({ gstMode: 'UNREGISTERED_ENROLLED', gstin: null, gstEnrolmentId: '291000012345ABC', addresses: { registered: true, pickup: true, returnAddress: true, pickupStateCode: 'MH' } }),
    );
    expect(statusOf(out, 'GST_OR_ENROLMENT')).toBe('FAILED');
    const home = buildVerificationChecklist(facts({ gstMode: 'UNREGISTERED_ENROLLED', gstin: null, gstEnrolmentId: '291000012345ABC' }));
    expect(statusOf(home, 'GST_OR_ENROLMENT')).toBe('PENDING');
  });

  it('requires category licences and warns before they expire', () => {
    const now = new Date('2026-12-24T10:00:00Z');
    const missing = buildVerificationChecklist(facts({ requiredLicenceTypes: ['FSSAI'] }));
    expect(statusOf(missing, 'CATEGORY_LICENCES')).toBe('NOT_STARTED');
    const expiring = buildVerificationChecklist(
      facts({
        requiredLicenceTypes: ['FSSAI'],
        licences: [{ licenceType: 'FSSAI', number: '12345678901234', verificationStatus: 'VERIFIED', validUntil: new Date(now.getTime() + 5 * 86_400_000), checkStatus: 'PASSED' }],
      }),
    );
    expect(statusOf(expiring, 'CATEGORY_LICENCES')).toBe('WARNING');
  });

  it('holds payout until the linked payment account is active', () => {
    const items = buildVerificationChecklist(facts({ linkedAccountActivated: false }));
    expect(statusOf(items, 'PAYOUT_ACCOUNT_VERIFIED')).toBe('PENDING');
    expect(submissionBlockers(items)).toEqual([]);
  });

  it('only lets verified, active sellers publish', () => {
    const base = { organisationStatus: 'ACTIVE', tier: 'NEW' as const, maxLiveBatches: 1, maxBatchTargetMinor: 15_000_000, maxAdvanceBps: 0 };
    expect(sellerCapabilities({ ...base, verificationStatus: 'IN_REVIEW' })).toMatchObject({ canCreateProducts: true, canPublishBatches: false });
    expect(sellerCapabilities({ ...base, verificationStatus: 'VERIFIED' })).toMatchObject({ canPublishBatches: true, brandPageIndexed: true });
    expect(sellerCapabilities({ ...base, verificationStatus: 'SUSPENDED' })).toMatchObject({ canCreateProducts: false, canPublishBatches: false });
    expect(sellerCapabilities({ ...base, verificationStatus: 'VERIFIED', organisationStatus: 'SUSPENDED' }).canPublishBatches).toBe(false);
  });
});

describe('seller policy from env', () => {
  it('reads tier caps, release policy and fees from env, never constants', () => {
    expect(tierCapsFromEnv(POLICY_ENV, 'ESTABLISHED')).toEqual({ maxLiveBatches: 3, maxBatchTargetMinor: 50_000_000n, maxAdvanceBps: 3000 });
    const config = releasePolicyConfigFromEnv(POLICY_ENV, { trustedMaxAdvanceBps: 9000 });
    expect(config.tiers.TRUSTED.maxAdvanceBps).toBe(7000);
    expect(releasePolicyConfigFromEnv(POLICY_ENV, { trustedMaxAdvanceBps: 4000 }).tiers.TRUSTED.maxAdvanceBps).toBe(4000);
    expect(config.tiers.NEW).toMatchObject({ maxAdvanceBps: 0, defaultAdvanceBps: 0, holdbackBps: 1000 });
    expect(config.buyerProtectionCapMinor).toBe(500_000n);
    expect(feeScheduleFromEnv(POLICY_ENV)).toMatchObject({ successFeeBps: 800, gstOnFeeBps: 1800, tcsBps: 50, tdsBps: 10 });
    expect(feeScheduleFromEnv(POLICY_ENV, 650).successFeeBps).toBe(650);
    expect(batchLimitsFromEnv({ ...POLICY_ENV, DELAY_FIRST_MAX_DAYS: 14 }).maxFirstDelayDays).toBe(14);
  });
});

describe('field encryption and IST day helpers', () => {
  const cipher = new FieldCipher({ ENCRYPTION_KEY: 'test-encryption-key-test-encryption-key' });

  it('round-trips with the same associated data only', () => {
    const blob = cipher.encrypt('123456789012', 'payout:org-1');
    expect(cipher.decrypt(blob, 'payout:org-1')).toBe('123456789012');
    expect(() => cipher.decrypt(blob, 'payout:org-2')).toThrow();
    const tampered = new Uint8Array(blob);
    tampered[tampered.length - 1] = tampered[tampered.length - 1]! ^ 1;
    expect(() => cipher.decrypt(tampered, 'payout:org-1')).toThrow();
  });

  it('computes IST midnight and 23:59:59 IST', () => {
    expect(startOfNextIstDay(new Date('2026-12-24T10:00:00Z')).toISOString()).toBe('2026-12-24T18:30:00.000Z');
    expect(startOfNextIstDay(new Date('2026-12-24T19:00:00Z')).toISOString()).toBe('2026-12-25T18:30:00.000Z');
    expect(endOfIstDay(new Date('2026-12-24T10:00:00Z')).toISOString()).toBe('2026-12-24T18:29:59.000Z');
  });
});

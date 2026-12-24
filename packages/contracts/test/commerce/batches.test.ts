import { describe, expect, it } from 'vitest';
import {
  BATCH_LIMITS,
  createBatchAmendmentSchema,
  isIstEndOfDay,
  publicBatchSchema,
  releasePolicySchema,
  replaceBatchTiersSchema,
  replaceBatchZonesSchema,
  updateBatchTermsSchema,
  type PublicBatchDto,
  type ReleasePolicy,
} from '../../src/commerce.js';
import { CUTOFF_IST, ID } from './fixtures.js';

const policy = (over: Partial<ReleasePolicy> = {}): ReleasePolicy => ({
  advanceBps: 3_000,
  dispatchBps: 6_000,
  holdbackBps: 1_000,
  advanceRequiresPo: true,
  buyerProtectionCapMinor: 500_000,
  maxPreorderTotalMinor: 1_000_000,
  ...over,
});

const tier = (code: string) => ({
  code,
  label: `Tier ${code}`,
  variantId: ID.a,
  unitsPerItem: 10,
  priceMinor: 49_000,
  maxQtyPerBuyer: 5,
});

describe('releasePolicySchema', () => {
  it('accepts a policy whose bps sum to 10000', () => {
    expect(releasePolicySchema.safeParse(policy()).success).toBe(true);
    expect(
      releasePolicySchema.safeParse(
        policy({ advanceBps: 0, dispatchBps: 9_000, holdbackBps: 1_000, maxPreorderTotalMinor: null }),
      ).success,
    ).toBe(true);
  });

  it('rejects a policy whose bps do not sum to 10000', () => {
    expect(releasePolicySchema.safeParse(policy({ holdbackBps: 900 })).success).toBe(false);
    expect(releasePolicySchema.safeParse(policy({ dispatchBps: 7_000 })).success).toBe(false);
  });

  it('requires a ≤ ₹10,000 pre-order cap and a PO when taking an advance', () => {
    expect(releasePolicySchema.safeParse(policy({ maxPreorderTotalMinor: null })).success).toBe(false);
    expect(releasePolicySchema.safeParse(policy({ maxPreorderTotalMinor: 1_000_001 })).success).toBe(false);
    expect(releasePolicySchema.safeParse(policy({ advanceRequiresPo: false })).success).toBe(false);
  });

  it('rejects unknown keys', () => {
    expect(releasePolicySchema.safeParse({ ...policy(), extra: 1 }).success).toBe(false);
  });
});

describe('replaceBatchTiersSchema', () => {
  it('accepts 1 to 5 tiers', () => {
    for (let n = 1; n <= 5; n += 1) {
      const tiers = Array.from({ length: n }, (_, i) => tier(`T${i}`));
      expect(replaceBatchTiersSchema.safeParse({ tiers }).success).toBe(true);
    }
  });

  it('rejects 0 or 6 tiers', () => {
    expect(replaceBatchTiersSchema.safeParse({ tiers: [] }).success).toBe(false);
    const six = Array.from({ length: 6 }, (_, i) => tier(`T${i}`));
    expect(replaceBatchTiersSchema.safeParse({ tiers: six }).success).toBe(false);
    expect(BATCH_LIMITS.maxTiers).toBe(5);
  });

  it('rejects duplicate tier codes', () => {
    expect(replaceBatchTiersSchema.safeParse({ tiers: [tier('A'), tier('A')] }).success).toBe(false);
  });

  it('rejects negative, zero or fractional prices', () => {
    expect(replaceBatchTiersSchema.safeParse({ tiers: [{ ...tier('A'), priceMinor: -100 }] }).success).toBe(false);
    expect(replaceBatchTiersSchema.safeParse({ tiers: [{ ...tier('A'), priceMinor: 0 }] }).success).toBe(false);
    expect(replaceBatchTiersSchema.safeParse({ tiers: [{ ...tier('A'), priceMinor: 49.5 }] }).success).toBe(false);
  });
});

describe('replaceBatchZonesSchema', () => {
  const zone = { code: 'KA', label: 'Karnataka', rule: { states: ['KA'] }, deliveryFeeMinor: 0 };

  it('accepts the three rule shapes', () => {
    expect(replaceBatchZonesSchema.safeParse({ zones: [zone] }).success).toBe(true);
    expect(
      replaceBatchZonesSchema.safeParse({
        zones: [{ ...zone, code: 'BLR', rule: { pincodePrefixes: ['560'] } }],
      }).success,
    ).toBe(true);
    expect(
      replaceBatchZonesSchema.safeParse({ zones: [{ ...zone, code: 'X', rule: { pincodes: ['560001'] } }] }).success,
    ).toBe(true);
  });

  it('rejects mixed rules, bad states and negative fees', () => {
    expect(
      replaceBatchZonesSchema.safeParse({ zones: [{ ...zone, rule: { states: ['KA'], pincodes: ['560001'] } }] })
        .success,
    ).toBe(false);
    expect(replaceBatchZonesSchema.safeParse({ zones: [{ ...zone, rule: { states: ['KAR'] } }] }).success).toBe(false);
    expect(replaceBatchZonesSchema.safeParse({ zones: [{ ...zone, deliveryFeeMinor: -1 }] }).success).toBe(false);
    expect(replaceBatchZonesSchema.safeParse({ zones: [] }).success).toBe(false);
  });
});

describe('updateBatchTermsSchema', () => {
  const terms = {
    targetCapitalMinor: 24_500_000,
    moqUnits: 500,
    maxUnits: 750,
    maxUnitsPerBuyer: 100,
    opensAt: '2027-02-01T10:00:00+05:30',
    cutoffAt: CUTOFF_IST,
    estProductionStartAt: '2027-03-03T10:00:00+05:30',
    estDispatchFrom: '2027-03-20T10:00:00+05:30',
    estDispatchBy: '2027-03-31T10:00:00+05:30',
    refundPolicyCode: 'PLATFORM_STANDARD_V1',
    returnPolicyCode: 'FOOD_DAMAGE_ONLY_48H',
    releasePolicy: policy(),
  };

  it('accepts the millet-pouch example (§5.1)', () => {
    const result = updateBatchTermsSchema.safeParse(terms);
    expect(result.error?.issues ?? []).toEqual([]);
  });

  it('accepts a partial patch', () => {
    expect(updateBatchTermsSchema.safeParse({ targetCapitalMinor: 1_000_000 }).success).toBe(true);
  });

  it('requires the cutoff at 23:59:59 IST', () => {
    expect(isIstEndOfDay(CUTOFF_IST)).toBe(true);
    expect(isIstEndOfDay('2027-02-28T18:29:59Z')).toBe(true);
    expect(updateBatchTermsSchema.safeParse({ cutoffAt: '2027-02-28T23:59:59Z' }).success).toBe(false);
  });

  it('enforces the 7–30 day window and dispatch ≤ cutoff + 45 days', () => {
    expect(updateBatchTermsSchema.safeParse({ ...terms, opensAt: '2027-02-25T10:00:00+05:30' }).success).toBe(false);
    expect(updateBatchTermsSchema.safeParse({ ...terms, estDispatchBy: '2027-04-30T10:00:00+05:30' }).success).toBe(
      false,
    );
  });

  it('enforces maxUnits between MOQ and 3 × MOQ', () => {
    expect(updateBatchTermsSchema.safeParse({ ...terms, maxUnits: 400 }).success).toBe(false);
    expect(updateBatchTermsSchema.safeParse({ ...terms, maxUnits: 1_600 }).success).toBe(false);
  });

  it('rejects negative money and unknown keys', () => {
    expect(updateBatchTermsSchema.safeParse({ targetCapitalMinor: -5 }).success).toBe(false);
    expect(updateBatchTermsSchema.safeParse({ ...terms, priceMinor: 100 }).success).toBe(false);
  });
});

describe('createBatchAmendmentSchema', () => {
  it('discriminates on type', () => {
    expect(
      createBatchAmendmentSchema.safeParse({
        type: 'CUTOFF_EXTENSION',
        newCutoffAt: '2027-03-07T23:59:59+05:30',
        reason: 'Need one more week to reach goal',
      }).success,
    ).toBe(true);
    expect(
      createBatchAmendmentSchema.safeParse({
        type: 'DISPATCH_DELAY',
        newEstDispatchBy: '2027-04-10T10:00:00+05:30',
        reason: 'Co-packer machine breakdown',
        evidenceAssetIds: [],
      }).success,
    ).toBe(false);
  });
});

describe('publicBatchSchema', () => {
  const dto: PublicBatchDto = {
    id: ID.a,
    publicCode: 'Ab3dE7gH',
    number: 1,
    status: 'LIVE',
    product: {
      id: ID.b,
      slug: 'ragi-chips',
      title: 'Ragi chips',
      brandName: 'Millet Co',
      shortDescription: 'Crunchy millet chips',
      categorySlug: 'snacks',
      primaryImageUrl: null,
      isRender: false,
    },
    seller: {
      organisationSlug: 'millet-co',
      displayName: 'Millet Co',
      legalName: 'Millet Co LLP',
      gstin: '29ABCDE1234F1ZW',
      registeredAddress: 'Bengaluru, KA 560001',
      supportEmail: 'help@milletco.in',
      supportPhoneE164: '+919876543210',
      grievanceOfficerName: 'A. Rao',
      grievanceEmail: 'grievance@milletco.in',
      grievanceOfficerDesignation: 'Grievance Officer',
      grievancePhoneE164: '+919876543211',
      fssaiLicenceNumber: '11224333000123',
      verified: true,
      tier: 'NEW',
    },
    termsVersionId: ID.c,
    termsLabel: 'v1.0',
    termsChecksumSha256: 'a'.repeat(64),
    targetCapitalMinor: 24_500_000,
    opensAt: '2027-02-01T10:00:00+05:30',
    cutoffAt: CUTOFF_IST,
    closeAt: null,
    estDispatchFrom: '2027-03-20T10:00:00+05:30',
    estDispatchBy: '2027-03-31T10:00:00+05:30',
    dispatchDeadlineAt: '2027-04-07T10:00:00+05:30',
    refundPolicyCode: 'PLATFORM_STANDARD_V1',
    returnPolicyCode: 'FOOD_DAMAGE_ONLY_48H',
    releasePolicy: policy(),
    tiers: [
      {
        id: ID.d,
        code: 'PACK_10',
        label: '10-pack',
        variantName: '60 g pouch',
        unitsPerItem: 10,
        priceMinor: 49_000,
        mrpMinor: 50_000,
        maxQtyPerBuyer: 5,
        maxItems: null,
        soldOut: false,
        unitSalePriceLabel: '₹81.67 per 100 g',
      },
    ],
    zones: [{ code: 'KA', label: 'Karnataka', deliveryFeeMinor: 0, coverageSummary: 'Karnataka' }],
    minPriceMinor: 49_000,
    progress: null,
    updates: [],
  };

  it('accepts progress = null before the public threshold', () => {
    const parsed = publicBatchSchema.parse(dto);
    expect(parsed.progress).toBeNull();
  });

  it('accepts a populated progress block', () => {
    const withProgress = {
      ...dto,
      progress: { pctBps: 1_200, committedCapitalMinor: 2_940_000, buyerCount: 12, remainingUnits: 690, soldOut: false },
    };
    expect(publicBatchSchema.safeParse(withProgress).success).toBe(true);
  });

  it('does not allow progress to be omitted', () => {
    const { progress: _omit, ...rest } = dto;
    expect(publicBatchSchema.safeParse(rest).success).toBe(false);
  });
});

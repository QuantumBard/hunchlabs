import { batchSchema } from '@hunchlabs/contracts';
import { batchTermsViolations, computeDispatchDeadlineAt, isProgressPublic } from '@hunchlabs/domain';
import { describe, expect, it } from 'vitest';

import {
  coverageSummary,
  coveredStates,
  defaultTermsDates,
  fallbackStateForPin,
  generatePublicCode,
  type PincodeLookup,
  structuralDateIssues,
  termsChecksum,
  zoneMatches,
} from '../../../src/modules/batches/batch-terms.helpers';

const NOW = new Date('2026-12-24T10:00:00Z');

describe('batch draft defaults', () => {
  it('produces dates that pass the submit-time rules (I-11 window, IST end of day, dispatch ≤ cutoff + 45 d)', () => {
    const dates = defaultTermsDates(NOW);
    expect(dates.opensAt.toISOString()).toBe('2026-12-24T18:30:00.000Z');
    expect(dates.cutoffAt.toISOString()).toBe('2027-01-15T18:29:59.000Z');
    expect(structuralDateIssues(dates)).toEqual([]);
    const violations = batchTermsViolations({
      targetCapitalMinor: 30_000_000n,
      sellerMaxBatchTargetMinor: 50_000_000n,
      moqUnits: 100,
      maxUnits: 300,
      maxUnitsPerBuyer: 10,
      tiers: [{ priceMinor: 120_000n, mrpMinor: 150_000n, unitsPerItem: 1, maxQtyPerBuyer: 5 }],
      zones: [{ code: 'KA', coveredStateCodes: ['KA'], deliveryFeeMinor: 4_900n }],
      gstMode: 'REGULAR',
      sellerStateCode: 'KA',
      ...dates,
      dispatchDeadlineAt: computeDispatchDeadlineAt(dates.estDispatchBy),
    });
    expect(violations).toEqual([]);
  });

  it('flags structural date errors with field paths', () => {
    const dates = defaultTermsDates(NOW);
    const issues = structuralDateIssues({ ...dates, cutoffAt: dates.opensAt, estDispatchBy: new Date(dates.estDispatchFrom.getTime() - 1) });
    expect(issues.map((issue) => issue.path)).toEqual(expect.arrayContaining([['cutoffAt'], ['estDispatchBy']]));
  });
});

describe('public share codes and terms checksum', () => {
  it('generates 8-character unambiguous codes the contracts accept', () => {
    for (let i = 0; i < 200; i += 1) {
      const code = generatePublicCode();
      expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    }
    expect(batchSchema.shape.publicCode.safeParse(generatePublicCode()).success).toBe(true);
  });

  it('hashes canonical JSON, so key order never changes the checksum', () => {
    const a = termsChecksum({ b: 1, a: { y: [1, 2], x: 'z' } });
    const b = termsChecksum({ a: { x: 'z', y: [1, 2] }, b: 1 });
    expect(a).toMatch(/^[a-f0-9]{64}$/);
    expect(a).toBe(b);
    expect(termsChecksum({ a: { x: 'z', y: [2, 1] }, b: 1 })).not.toBe(a);
  });
});

describe('delivery zones', () => {
  const lookup: PincodeLookup = {
    statesForPrefix: async (prefix) => (prefix === '560' ? ['KA'] : []),
    stateForPincode: async (pincode) => (pincode === '110001' ? 'DL' : null),
  };

  it('matches PINs by state, prefix or exact list', () => {
    expect(zoneMatches({ states: ['KA', 'TN'] }, '560001', 'KA')).toBe(true);
    expect(zoneMatches({ states: ['KA'] }, '560001', null)).toBe(false);
    expect(zoneMatches({ pincodePrefixes: ['400', '411'] }, '411045', 'MH')).toBe(true);
    expect(zoneMatches({ pincodes: ['110001'] }, '110002', 'DL')).toBe(false);
  });

  it('resolves covered states from the directory, falling back to postal circles', async () => {
    expect(await coveredStates({ pincodePrefixes: ['560', '400'] }, lookup)).toEqual(['KA', 'MH']);
    expect(await coveredStates({ pincodes: ['110001', '600001'] }, lookup)).toEqual(['DL', 'TN']);
    expect(fallbackStateForPin('56')).toBe('KA');
    expect(fallbackStateForPin('00')).toBeNull();
  });

  it('summarises coverage without listing every PIN', () => {
    expect(coverageSummary({ states: ['KA'] })).toBe('Karnataka');
    expect(coverageSummary({ states: ['KA', 'TN', 'KL', 'AP'] })).toBe('Karnataka, Tamil Nadu, Kerala and 1 more');
    expect(coverageSummary({ pincodePrefixes: ['400'] })).toBe('PIN codes starting 400');
    expect(coverageSummary({ pincodes: ['560001', '560002'] })).toBe('2 selected PIN codes');
  });
});

describe('public funding progress visibility (Plan 03 D11)', () => {
  it('shows progress from 10 % or 10 buyers and never hides it again', () => {
    expect(isProgressPublic({ committedCapitalMinor: 99_999n, targetCapitalMinor: 1_000_000n, buyerCount: 9 })).toBe(false);
    expect(isProgressPublic({ committedCapitalMinor: 100_000n, targetCapitalMinor: 1_000_000n, buyerCount: 1 })).toBe(true);
    expect(isProgressPublic({ committedCapitalMinor: 10n, targetCapitalMinor: 1_000_000n, buyerCount: 10 })).toBe(true);
    expect(isProgressPublic({ committedCapitalMinor: 0n, targetCapitalMinor: 1_000_000n, buyerCount: 0, progressPublicAt: NOW })).toBe(true);
  });
});

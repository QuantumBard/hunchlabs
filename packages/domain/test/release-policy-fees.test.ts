import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  buildReleasePolicy,
  computeNetProceeds,
  computeTrancheBreakdown,
  planAdvanceRelease,
  selectAdvanceShares,
  DomainError,
  maxPreorderTotalForAdvance,
  releasePolicyViolations,
  SELLER_TIERS,
  splitIntoTranches,
} from '../src/index.js';

describe('release policy (§6.4)', () => {
  it('builds tier defaults', () => {
    expect(buildReleasePolicy('NEW')).toEqual({
      advanceBps: 3000,
      dispatchBps: 6000,
      holdbackBps: 1000,
      advanceRequiresPo: true,
      buyerProtectionCapMinor: 500_000n,
      maxPreorderTotalMinor: 1_000_000n,
    });
    expect(buildReleasePolicy('ESTABLISHED')).toMatchObject({ advanceBps: 5000, dispatchBps: 4000, holdbackBps: 1000 });
    expect(buildReleasePolicy('TRUSTED', { requestedAdvanceBps: 7000 })).toMatchObject({ dispatchBps: 2000 });
    expect(buildReleasePolicy('NEW', { requestedAdvanceBps: 0 })).toMatchObject({
      advanceBps: 0,
      dispatchBps: 9000,
      maxPreorderTotalMinor: null,
    });
  });
  it('rejects an advance above the tier maximum', () => {
    expect(() => buildReleasePolicy('NEW', { requestedAdvanceBps: 3001 })).toThrow(DomainError);
  });
  it('keeps advance exposure within Buyer Protection', () => {
    expect(maxPreorderTotalForAdvance(3000)).toBe(1_000_000n);
    expect(maxPreorderTotalForAdvance(7000)).toBe(714_285n);
    for (const tier of SELLER_TIERS) {
      expect(releasePolicyViolations(buildReleasePolicy(tier), tier)).toEqual([]);
    }
  });
  it('flags hand-edited policies', () => {
    const p = buildReleasePolicy('NEW');
    expect(releasePolicyViolations({ ...p, advanceBps: 6000, dispatchBps: 3000 }, 'NEW')).toEqual([
      'ADVANCE_EXCEEDS_TIER',
      'ADVANCE_EXPOSURE_EXCEEDS_BUYER_PROTECTION',
    ]);
    expect(releasePolicyViolations({ ...p, holdbackBps: 500 }, 'NEW')).toEqual(['BPS_SUM_NOT_10000', 'HOLDBACK_BELOW_TIER_MINIMUM']);
    expect(releasePolicyViolations({ ...p, maxPreorderTotalMinor: null, advanceRequiresPo: false }, 'NEW')).toEqual([
      'ADVANCE_REQUIRES_PO',
      'PREORDER_CAP_REQUIRED_FOR_ADVANCE',
    ]);
  });
  it('releases Tranche A in whole shares, largest first, never over the target', () => {
    // Walkthrough batch: shares are 30 % of ₹478 and ₹738 (delivery included), oldest first.
    const shares = [{ id: 'oldest', amountMinor: 14_340n }, { id: 'newer', amountMinor: 22_140n }];
    expect(selectAdvanceShares(shares, 30_000n)).toEqual({ selected: [shares[1]], totalMinor: 22_140n });
    expect(selectAdvanceShares(shares, 36_480n).totalMinor).toBe(36_480n);
    expect(selectAdvanceShares(shares, 14_339n)).toEqual({ selected: [], totalMinor: 0n });
    // Ties keep the caller's order; empty shares are never selected.
    const tied = [{ id: 'a', amountMinor: 100n }, { id: 'b', amountMinor: 100n }, { id: 'z', amountMinor: 0n }];
    expect(selectAdvanceShares(tied, 150n).selected.map((s) => s.id)).toEqual(['a']);
  });
  it('plans a request: full request releases every share, the PO and request cap it (rule 1)', () => {
    const shares = [{ amountMinor: 14_340n }, { amountMinor: 22_140n }];
    expect(planAdvanceRelease({ shares, requestedMinor: 36_480n, supplierPoAmountMinor: 50_000n })).toMatchObject({
      availableMinor: 36_480n,
      capMinor: 36_480n,
      releaseMinor: 36_480n,
    });
    expect(planAdvanceRelease({ shares, requestedMinor: 50_000n, supplierPoAmountMinor: 30_000n })).toMatchObject({ capMinor: 30_000n, targetMinor: 30_000n, releaseMinor: 22_140n });
    expect(planAdvanceRelease({ shares, requestedMinor: 20_000n, supplierPoAmountMinor: 50_000n })).toMatchObject({ targetMinor: 20_000n, releaseMinor: 14_340n });
    expect(() => planAdvanceRelease({ shares, requestedMinor: -1n, supplierPoAmountMinor: 1n })).toThrow(DomainError);
  });
  it('share selection never overshoots, misses by less than the smallest skipped share, and re-plans identically (property)', () => {
    fc.assert(
      fc.property(fc.array(fc.bigInt({ min: 1n, max: 500_000n }), { maxLength: 40 }), fc.bigInt({ min: 0n, max: 5_000_000n }), (amounts, target) => {
        const shares = amounts.map((amountMinor, i) => ({ i, amountMinor }));
        const { selected, totalMinor } = selectAdvanceShares(shares, target);
        expect(totalMinor).toBe(selected.reduce((sum, s) => sum + s.amountMinor, 0n));
        expect(totalMinor <= target).toBe(true);
        const skipped = shares.filter((s) => !selected.includes(s));
        for (const share of skipped) expect(totalMinor + share.amountMinor > target).toBe(true);
        const again = selectAdvanceShares(shares, totalMinor);
        expect(again.selected.map((s) => s.i)).toEqual(selected.map((s) => s.i));
      }),
    );
  });
  it('tranches always sum to the total (property)', () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 10n ** 12n }),
        fc.constantFrom(...SELLER_TIERS),
        fc.integer({ min: 0, max: 3000 }),
        (total, tier, advance) => {
          const s = splitIntoTranches(total, buildReleasePolicy(tier, { requestedAdvanceBps: advance }));
          expect(s.advanceMinor + s.dispatchMinor + s.holdbackMinor).toBe(total);
        },
      ),
    );
  });
});

describe('net proceeds and tranches (§6.6 golden values)', () => {
  const proceeds = computeNetProceeds({ lines: [{ grossMinor: 24_500_000n, gstRateBps: 500 }], gstMode: 'REGULAR' });

  it('matches the worked example to the paisa', () => {
    expect(proceeds).toEqual({
      grossMinor: 24_500_000n,
      taxableValueMinor: 23_333_333n,
      goodsTaxMinor: 1_166_667n,
      successFeeMinor: 1_470_000n,
      gstOnFeeMinor: 264_600n,
      tcsMinor: 116_667n,
      tdsMinor: 23_333n,
      totalDeductionsMinor: 1_874_600n,
      netToSellerMinor: 22_625_400n,
    });
  });

  it('splits ESTABLISHED 50/40/10 with all deductions from Tranche B', () => {
    const b = computeTrancheBreakdown({ proceeds, policy: buildReleasePolicy('ESTABLISHED') });
    expect(b.advance).toEqual({ grossMinor: 12_250_000n, deductionsMinor: 0n, netMinor: 12_250_000n });
    expect(b.dispatch).toEqual({ grossMinor: 9_800_000n, deductionsMinor: 1_874_600n, netMinor: 7_925_400n });
    expect(b.holdback).toEqual({ grossMinor: 2_450_000n, deductionsMinor: 0n, netMinor: 2_450_000n });
    expect(b.totalNetMinor).toBe(22_625_400n);
  });

  it('moves the advance above the PO into Tranche B and supports TDS from A', () => {
    const b = computeTrancheBreakdown({
      proceeds,
      policy: buildReleasePolicy('ESTABLISHED'),
      supplierPoAmountMinor: 10_000_000n,
      tdsFromAdvance: true,
    });
    expect(b.advance).toEqual({ grossMinor: 10_000_000n, deductionsMinor: 23_333n, netMinor: 9_976_667n });
    expect(b.dispatch.grossMinor).toBe(12_050_000n);
    expect(b.dispatch.deductionsMinor).toBe(1_851_267n);
    expect(b.totalNetMinor).toBe(22_625_400n);
  });

  it('§6.6a: ₹1,00,000 at 6 % nets ≈ ₹92,349', () => {
    const p = computeNetProceeds({ lines: [{ grossMinor: 10_000_000n, gstRateBps: 500 }], gstMode: 'REGULAR' });
    expect(p.netToSellerMinor).toBe(9_234_857n);
    expect((p.netToSellerMinor + 50n) / 100n).toBe(92_349n);
  });

  it('applies GST-mode rules: no TCS for unregistered-enrolled, gross = taxable for non-regular', () => {
    const unreg = computeNetProceeds({ lines: [{ grossMinor: 1_000_000n, gstRateBps: 500 }], gstMode: 'UNREGISTERED_ENROLLED' });
    expect(unreg.taxableValueMinor).toBe(1_000_000n);
    expect(unreg.tcsMinor).toBe(0n);
    const comp = computeNetProceeds({ lines: [{ grossMinor: 1_000_000n, gstRateBps: 500 }], gstMode: 'COMPOSITION' });
    expect(comp.tcsMinor).toBe(5_000n);
    const founding = computeNetProceeds({
      lines: [{ grossMinor: 1_000_000n, gstRateBps: 500 }],
      gstMode: 'REGULAR',
      schedule: { successFeeBps: 0, gstOnFeeBps: 1800, tcsBps: 50, tdsBps: 10, tdsBase: 'TAXABLE_VALUE', rounding: 'HALF_UP' },
      tdsExempt: true,
    });
    expect(founding.successFeeMinor + founding.gstOnFeeMinor + founding.tdsMinor).toBe(0n);
  });

  it('net = gross − deductions and tranches sum to net (property)', () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({ grossMinor: fc.bigInt({ min: 0n, max: 10n ** 10n }), gstRateBps: fc.constantFrom(0, 500, 1200, 1800) }), {
          minLength: 1,
          maxLength: 5,
        }),
        fc.constantFrom('REGULAR' as const, 'COMPOSITION' as const, 'UNREGISTERED_ENROLLED' as const),
        fc.constantFrom(...SELLER_TIERS),
        (lines, gstMode, tier) => {
          const p = computeNetProceeds({ lines, gstMode });
          expect(p.netToSellerMinor).toBe(p.grossMinor - p.totalDeductionsMinor);
          expect(p.taxableValueMinor + p.goodsTaxMinor).toBe(p.grossMinor);
          const b = computeTrancheBreakdown({ proceeds: p, policy: buildReleasePolicy(tier) });
          expect(b.totalNetMinor).toBe(p.netToSellerMinor);
          expect(b.advance.deductionsMinor).toBe(0n);
          expect(b.dispatch.netMinor >= 0n).toBe(true);
        },
      ),
    );
  });
});

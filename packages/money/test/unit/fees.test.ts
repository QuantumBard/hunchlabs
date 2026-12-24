import { computeNetProceeds, computeTrancheBreakdown, DEFAULT_FEE_SCHEDULE } from '@hunchlabs/domain';
import { describe, expect, it } from 'vitest';

import { feeScheduleFor } from '../../src/index.js';
import { testConfig } from './helpers.js';

/**
 * Plan 02 §6.6 worked example: 500 × 10-pack at ₹490 = ₹2,45,000 GST-inclusive, 5 % GST,
 * registered seller, 6 % success fee + 18 % GST, TCS 0.5 % and TDS 0.1 % of taxable value.
 */
describe('fees, GST on fee, TCS and TDS (Plan 02 §6.6 / §6.6a)', () => {
  const schedule = feeScheduleFor(testConfig(), 600);
  const proceeds = computeNetProceeds({ lines: [{ grossMinor: 24_500_000n, gstRateBps: 500 }], gstMode: 'REGULAR', schedule });

  it('uses the env defaults (6 % fee, 18 % GST, 0.5 % TCS, 0.1 % TDS)', () => {
    expect(schedule).toMatchObject({ successFeeBps: 600, gstOnFeeBps: 1800, tcsBps: 50, tdsBps: 10, tdsBase: 'TAXABLE_VALUE' });
    expect(DEFAULT_FEE_SCHEDULE.successFeeBps).toBe(600);
  });

  it('matches every worked number to the paisa', () => {
    expect(proceeds.taxableValueMinor).toBe(23_333_333n); // ₹2,33,333.33
    expect(proceeds.successFeeMinor).toBe(1_470_000n); // ₹14,700.00
    expect(proceeds.gstOnFeeMinor).toBe(264_600n); // ₹2,646.00
    expect(proceeds.tcsMinor).toBe(116_667n); // ₹1,166.67
    expect(proceeds.tdsMinor).toBe(23_333n); // ₹233.33
    expect(proceeds.netToSellerMinor).toBe(22_625_400n); // ₹2,26,254.00
    expect(proceeds.goodsTaxMinor).toBe(1_166_667n); // seller's own GST ₹11,666.67
  });

  it('splits the net into A/B/C = ₹1,22,500 / ₹79,254 / ₹24,500 with all deductions on B', () => {
    const policy = { advanceBps: 5000, dispatchBps: 4000, holdbackBps: 1000, advanceRequiresPo: true, buyerProtectionCapMinor: 500_000n, maxPreorderTotalMinor: null };
    const tranches = computeTrancheBreakdown({ proceeds, policy });
    expect([tranches.advance.netMinor, tranches.dispatch.netMinor, tranches.holdback.netMinor]).toEqual([12_250_000n, 7_925_400n, 2_450_000n]);
    expect(tranches.dispatch.deductionsMinor).toBe(1_874_600n);
    expect(tranches.totalNetMinor).toBe(proceeds.netToSellerMinor);
  });

  it('collects no TCS from unregistered-enrolled sellers and no goods GST split for composition sellers', () => {
    const unregistered = computeNetProceeds({ lines: [{ grossMinor: 24_500_000n, gstRateBps: 500 }], gstMode: 'UNREGISTERED_ENROLLED', schedule });
    expect(unregistered.tcsMinor).toBe(0n);
    expect(unregistered.taxableValueMinor).toBe(24_500_000n);
    const composition = computeNetProceeds({ lines: [{ grossMinor: 24_500_000n, gstRateBps: 500 }], gstMode: 'COMPOSITION', schedule });
    expect(composition.tcsMinor).toBe(122_500n);
    expect(composition.goodsTaxMinor).toBe(0n);
  });

  it('Founding Maker (0 % fee) pays no fee and no GST on fee', () => {
    const free = computeNetProceeds({ lines: [{ grossMinor: 24_500_000n, gstRateBps: 500 }], gstMode: 'REGULAR', schedule: feeScheduleFor(testConfig(), 0) });
    expect(free.successFeeMinor).toBe(0n);
    expect(free.gstOnFeeMinor).toBe(0n);
    expect(free.tcsMinor).toBe(116_667n);
  });
});

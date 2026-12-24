import { payoutReleaseBlockers, planAdvanceRelease, tierAllowsAdvance } from '@hunchlabs/domain';
import { describe, expect, it } from 'vitest';

import { evaluatePreorderRisk, grievancePath, riskHolds, RISK_THRESHOLDS, shipmentPath, transferPlan } from '../../src/index.js';
import { testConfig } from './helpers.js';

const now = new Date('2026-12-24T10:00:00Z');
const ready = {
  payoutType: 'PRODUCTION_ADVANCE' as const,
  batchStatus: 'FUNDED' as const,
  advanceBps: 3000,
  sellerTier: 'NEW' as const,
  supplierPoVerified: true,
  requestedById: 'seller-owner',
  approvedById: 'finance-2',
  payoutAccountStatus: 'VERIFIED' as const,
  payoutAccountCoolingOffUntil: null,
  linkedAccountStatus: 'ACTIVATED' as const,
  sellerRiskHold: false,
  batchRiskHold: false,
  now,
};

describe('release-policy gates (Plan 02 §6.4)', () => {
  const config = testConfig().releaseConfig;

  it('allows a NEW seller ≤ 30 % at FUNDED only with a verified PO and a second approver', () => {
    expect(payoutReleaseBlockers({ ...ready, config })).toEqual([]);
    expect(payoutReleaseBlockers({ ...ready, config, supplierPoVerified: false })).toContain('SUPPLIER_PO_NOT_VERIFIED');
    expect(payoutReleaseBlockers({ ...ready, config, approvedById: null })).toContain('APPROVAL_MISSING');
    expect(payoutReleaseBlockers({ ...ready, config, approvedById: 'seller-owner' })).toContain('MAKER_CHECKER_VIOLATION');
    expect(payoutReleaseBlockers({ ...ready, config, advanceBps: 5000 })).toContain('ADVANCE_NOT_ALLOWED_FOR_TIER');
    expect(payoutReleaseBlockers({ ...ready, config, batchStatus: 'IN_PRODUCTION' })).toContain('BATCH_NOT_FUNDED');
    expect(tierAllowsAdvance('ESTABLISHED', 5000, config)).toBe(true);
  });

  it('freezes releases on risk holds, account cooling-off (incl. MFA reset) and inactive linked accounts', () => {
    expect(payoutReleaseBlockers({ ...ready, config, batchRiskHold: true })).toContain('BATCH_RISK_HOLD');
    expect(payoutReleaseBlockers({ ...ready, config, sellerRiskHold: true })).toContain('SELLER_RISK_HOLD');
    expect(payoutReleaseBlockers({ ...ready, config, payoutAccountCoolingOffUntil: new Date(now.getTime() + 72 * 3_600_000) })).toContain('PAYOUT_ACCOUNT_COOLING_OFF');
    expect(payoutReleaseBlockers({ ...ready, config, payoutAccountCoolingOffUntil: new Date(now.getTime() - 1) })).toEqual([]);
    expect(payoutReleaseBlockers({ ...ready, config, linkedAccountStatus: 'UNDER_REVIEW' })).toContain('LINKED_ACCOUNT_NOT_ACTIVATED');
    expect(payoutReleaseBlockers({ ...ready, config, payoutAccountStatus: 'PENDING_VERIFICATION' })).toContain('PAYOUT_ACCOUNT_NOT_VERIFIED');
  });

  it('dispatch and holdback releases need the right batch state', () => {
    const b = { ...ready, config, payoutType: 'DISPATCH_RELEASE' as const, supplierPoVerified: false, requestedById: null };
    expect(payoutReleaseBlockers({ ...b, batchStatus: 'DISPATCHING' })).toEqual([]);
    expect(payoutReleaseBlockers({ ...b, batchStatus: 'IN_PRODUCTION' })).toContain('BATCH_NOT_DISPATCHING');
    const c = { ...b, payoutType: 'HOLDBACK_RELEASE' as const };
    expect(payoutReleaseBlockers({ ...c, batchStatus: 'DELIVERED' })).toEqual([]);
    expect(payoutReleaseBlockers({ ...c, batchStatus: 'DISPATCHED' })).toContain('BATCH_NOT_DELIVERED');
  });

  it('Tranche A = whole held shares up to min(requested, shares, PO)', () => {
    const shares = [{ amountMinor: 14_700n }, { amountMinor: 14_700n }];
    expect(planAdvanceRelease({ shares, requestedMinor: 100_000n, supplierPoAmountMinor: 100_000n }).releaseMinor).toBe(29_400n);
    expect(planAdvanceRelease({ shares, requestedMinor: 100_000n, supplierPoAmountMinor: 20_000n }).releaseMinor).toBe(14_700n);
    expect(planAdvanceRelease({ shares, requestedMinor: 10_000n, supplierPoAmountMinor: 100_000n }).releaseMinor).toBe(0n);
  });

  it('order transfers split the total A/B/C exactly and skip empty tranches', () => {
    const lines = transferPlan(49_001n, { advanceBps: 3000, dispatchBps: 6000, holdbackBps: 1000 }, 'acc_1');
    expect(lines.map((l) => l.tranche)).toEqual(['A', 'B', 'C']);
    expect(lines.reduce((a, l) => a + l.amountMinor, 0n)).toBe(49_001n);
    const noAdvance = transferPlan(10_000n, { advanceBps: 0, dispatchBps: 9000, holdbackBps: 1000 }, 'acc_1');
    expect(noAdvance.map((l) => [l.tranche, l.amountMinor])).toEqual([['B', 9_000n], ['C', 1_000n]]);
  });
});

describe('risk rules (Plan 02 §8.2)', () => {
  const clean = { instrumentAccountCount: 1, instrumentUsedBySellerMember: false, sharesDeviceWithSellerMember: false, addressBuyerCount: 1, accountAgeDays: 400, buyerPreorders24h: 1 };

  it('a clean pre-order raises nothing', () => {
    expect(evaluatePreorderRisk(clean)).toEqual([]);
    expect(riskHolds([])).toBe(false);
  });

  it('self-purchase / linked instruments and devices hold the pre-order', () => {
    const signals = evaluatePreorderRisk({ ...clean, instrumentUsedBySellerMember: true });
    expect(signals.map((s) => s.code)).toEqual(['LINKED_TO_SELLER']);
    expect(riskHolds(signals)).toBe(true);
    expect(evaluatePreorderRisk({ ...clean, sharesDeviceWithSellerMember: true })[0]?.holds).toBe(true);
  });

  it('shared instruments above the threshold hold; at the threshold they do not', () => {
    expect(evaluatePreorderRisk({ ...clean, instrumentAccountCount: RISK_THRESHOLDS.sharedInstrumentMaxAccounts })).toEqual([]);
    expect(evaluatePreorderRisk({ ...clean, instrumentAccountCount: 3 })[0]).toMatchObject({ code: 'SHARED_INSTRUMENT', holds: true });
  });

  it('address clusters signal above 3 and hold above 5', () => {
    expect(evaluatePreorderRisk({ ...clean, addressBuyerCount: 3 })).toEqual([]);
    expect(evaluatePreorderRisk({ ...clean, addressBuyerCount: 4 })[0]).toMatchObject({ code: 'ADDRESS_CLUSTER', holds: false, score: 40 });
    expect(evaluatePreorderRisk({ ...clean, addressBuyerCount: 6 })[0]).toMatchObject({ code: 'ADDRESS_CLUSTER', holds: true, score: 70 });
  });

  it('new accounts with bursts of pre-orders hold', () => {
    expect(evaluatePreorderRisk({ ...clean, accountAgeDays: 2, buyerPreorders24h: 4 })[0]).toMatchObject({ code: 'NEW_ACCOUNT_VELOCITY', holds: true });
    expect(evaluatePreorderRisk({ ...clean, accountAgeDays: 8, buyerPreorders24h: 9 })).toEqual([]);
    expect(evaluatePreorderRisk({ ...clean, accountAgeDays: null, buyerPreorders24h: 9 })).toEqual([]);
  });
});

describe('state paths', () => {
  it('shipments walk forward through legal states only', () => {
    expect(shipmentPath('PENDING', 'DELIVERED')).toEqual(['HANDED_OVER', 'DELIVERED']);
    expect(shipmentPath('HANDED_OVER', 'OUT_FOR_DELIVERY')).toEqual(['IN_TRANSIT', 'OUT_FOR_DELIVERY']);
    expect(shipmentPath('IN_TRANSIT', 'LOST')).toEqual(['LOST']);
    expect(shipmentPath('DELIVERED', 'IN_TRANSIT')).toBeNull();
    expect(shipmentPath('PENDING', 'RTO_DELIVERED')).toBeNull();
  });

  it('grievances take the shortest legal route and never skip review', () => {
    expect(grievancePath('OPEN', 'RESOLVED')).toEqual(['ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED']);
    expect(grievancePath('AWAITING_BUYER', 'RESOLVED')).toEqual(['IN_PROGRESS', 'RESOLVED']);
    expect(grievancePath('ESCALATED', 'RESOLVED')).toEqual(['IN_PROGRESS', 'RESOLVED']);
    expect(grievancePath('OPEN', 'ESCALATED')).toEqual(['ESCALATED']);
    expect(() => grievancePath('CLOSED', 'OPEN')).toThrow();
  });
});

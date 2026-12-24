import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  computeCommittedTotals,
  detectConcentration,
  detectLateSurge,
  evaluateBatchFunding,
  type EvaluateBatchFundingInput,
  type FundingPreorder,
  fundingProgressBps,
  isProgressPublic,
  PREORDER_STATUSES,
} from '../src/index.js';

describe('computeCommittedTotals (I-3)', () => {
  it('counts only CLEAR pre-orders in counting states', () => {
    const rows: FundingPreorder[] = [
      { status: 'CONFIRMED', riskStatus: 'CLEAR', itemsSubtotalMinor: 49_000n, units: 10, buyerId: 'a' },
      { status: 'CONFIRMED', riskStatus: 'CLEAR', itemsSubtotalMinor: 4_900n, units: 1, buyerId: 'a' },
      { status: 'LOCKED', riskStatus: 'CLEAR', itemsSubtotalMinor: 94_000n, units: 20, buyerId: 'b' },
      { status: 'CONFIRMED', riskStatus: 'HELD', itemsSubtotalMinor: 225_000n, units: 50, buyerId: 'c' },
      { status: 'CONFIRMED', riskStatus: 'VOIDED', itemsSubtotalMinor: 1_000n, units: 1, buyerId: 'd' },
      { status: 'PENDING_PAYMENT', riskStatus: 'CLEAR', itemsSubtotalMinor: 4_900n, units: 1, buyerId: 'e' },
      { status: 'REFUNDING', riskStatus: 'CLEAR', itemsSubtotalMinor: 4_900n, units: 1, buyerId: 'f' },
      { status: 'RESERVED', riskStatus: 'CLEAR', itemsSubtotalMinor: 49_000n, units: 10, buyerId: 'g' },
    ];
    expect(computeCommittedTotals(rows)).toEqual({
      committedCapitalMinor: 147_900n,
      committedUnits: 31,
      committedPreorderCount: 3,
      committedBuyerCount: 2,
      heldCapitalMinor: 225_000n,
      heldPreorderCount: 1,
      reservedCapitalMinor: 49_000n,
      reservedUnits: 10,
    });
  });

  it('committed ≤ Σ of all CLEAR amounts and never counts HELD (property)', () => {
    const row = fc.record({
      status: fc.constantFrom(...PREORDER_STATUSES),
      riskStatus: fc.constantFrom('CLEAR' as const, 'HELD' as const, 'VOIDED' as const),
      itemsSubtotalMinor: fc.bigInt({ min: 0n, max: 10n ** 9n }),
      units: fc.integer({ min: 0, max: 500 }),
      buyerId: fc.constantFrom('a', 'b', 'c', 'd'),
    });
    fc.assert(
      fc.property(fc.array(row, { maxLength: 40 }), (rows) => {
        const t = computeCommittedTotals(rows);
        const clearSum = rows.filter((r) => r.riskStatus === 'CLEAR').reduce((a, r) => a + r.itemsSubtotalMinor, 0n);
        expect(t.committedCapitalMinor + t.reservedCapitalMinor <= clearSum).toBe(true);
        const withoutHeld = computeCommittedTotals(rows.filter((r) => r.riskStatus !== 'HELD'));
        expect(withoutHeld.committedCapitalMinor).toBe(t.committedCapitalMinor);
      }),
    );
  });
});

describe('evaluateBatchFunding (§5.4)', () => {
  const closeAt = new Date('2027-02-28T18:29:59Z');
  const base: EvaluateBatchFundingInput = {
    batchStatus: 'LIVE',
    paymentMode: 'HELD_UPFRONT',
    targetCapitalMinor: 24_500_000n,
    committedCapitalMinor: 24_500_000n,
    closeAt,
    now: new Date(closeAt.getTime() + 31 * 60_000),
    pendingPaymentCount: 0,
    openRiskSignals: [],
  };

  it('stays open before closeAt', () => {
    expect(evaluateBatchFunding({ ...base, now: new Date(closeAt.getTime() - 1) })).toEqual({ outcome: 'OPEN' });
  });
  it('waits for pending payments inside the 30-minute grace', () => {
    const now = new Date(closeAt.getTime() + 10 * 60_000);
    expect(evaluateBatchFunding({ ...base, now, pendingPaymentCount: 2 })).toEqual({
      outcome: 'AWAIT_PAYMENT_GRACE',
      until: new Date(closeAt.getTime() + 30 * 60_000),
    });
    expect(evaluateBatchFunding({ ...base, now, pendingPaymentCount: 0 })).toEqual({ outcome: 'FUNDED' });
    expect(evaluateBatchFunding({ ...base, pendingPaymentCount: 2 })).toEqual({ outcome: 'FUNDED' });
  });
  it('funds at exactly the target and fails one paisa below', () => {
    expect(evaluateBatchFunding(base)).toEqual({ outcome: 'FUNDED' });
    expect(evaluateBatchFunding({ ...base, committedCapitalMinor: 24_499_999n })).toEqual({ outcome: 'FAILED', reason: 'BELOW_TARGET' });
  });
  it('needs review when CONCENTRATION or LATE_SURGE is open', () => {
    expect(evaluateBatchFunding({ ...base, batchStatus: 'CLOSING', openRiskSignals: ['LATE_SURGE', 'ADDRESS_CLUSTER'] })).toEqual({
      outcome: 'NEEDS_REVIEW',
      openSignals: ['LATE_SURGE'],
    });
  });
  it('handles RESERVE_THEN_PAY: early collect at 1.4 × target, collect at close, decide at window end', () => {
    const rtp = { ...base, paymentMode: 'RESERVE_THEN_PAY' as const, committedCapitalMinor: 0n };
    const early = new Date(closeAt.getTime() - 86_400_000);
    expect(evaluateBatchFunding({ ...rtp, now: early, reservedCapitalMinor: 34_300_000n })).toEqual({ outcome: 'COLLECTING' });
    expect(evaluateBatchFunding({ ...rtp, now: early, reservedCapitalMinor: 34_299_999n })).toEqual({ outcome: 'OPEN' });
    expect(evaluateBatchFunding({ ...rtp, reservedCapitalMinor: 24_500_000n })).toEqual({ outcome: 'COLLECTING' });
    expect(evaluateBatchFunding({ ...rtp, reservedCapitalMinor: 1n })).toEqual({ outcome: 'FAILED', reason: 'BELOW_TARGET' });
    const collectionEndsAt = new Date(closeAt.getTime() + 72 * 3_600_000);
    const collecting = { ...rtp, batchStatus: 'COLLECTING' as const, collectionEndsAt };
    expect(evaluateBatchFunding({ ...collecting, now: new Date(collectionEndsAt.getTime() - 1) })).toEqual({ outcome: 'OPEN' });
    expect(evaluateBatchFunding({ ...collecting, now: collectionEndsAt, committedCapitalMinor: 24_500_000n })).toEqual({ outcome: 'FUNDED' });
    expect(evaluateBatchFunding({ ...collecting, now: collectionEndsAt })).toEqual({ outcome: 'FAILED', reason: 'BELOW_TARGET' });
  });
  it('refuses batches that are not evaluable', () => {
    expect(() => evaluateBatchFunding({ ...base, batchStatus: 'FUNDED' })).toThrow();
  });
});

describe('detectConcentration (§8.2)', () => {
  it('fires on top-5 > 25 % or one buyer > 10 %', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ buyerId: `b${String(i).padStart(2, '0')}`, amountMinor: 100n }));
    expect(detectConcentration(many).triggered).toBe(false);
    expect(detectConcentration(many).topNShareBps).toBe(1250);
    const whale = [...many, { buyerId: 'whale', amountMinor: 500n }];
    const r = detectConcentration(whale);
    expect(r.triggered).toBe(true);
    expect(r.topBuyerId).toBe('whale');
    expect(r.topBuyerShareBps).toBe(1111);
  });
  it('uses a strict "greater than" on exact shares', () => {
    // one buyer at exactly 10 %, top-5 at exactly 25 % → not triggered
    const rows = [
      { buyerId: 'a', amountMinor: 100n },
      { buyerId: 'b', amountMinor: 50n },
      { buyerId: 'c', amountMinor: 50n },
      { buyerId: 'd', amountMinor: 25n },
      { buyerId: 'e', amountMinor: 25n },
      ...Array.from({ length: 75 }, (_, i) => ({ buyerId: `z${i}`, amountMinor: 10n })),
    ];
    const r = detectConcentration(rows);
    expect(r.topBuyerShareBps).toBe(1000);
    expect(r.topNShareBps).toBe(2500);
    expect(r.triggered).toBe(false);
  });
  it('groups contributions by buyer', () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({ buyerId: i < 3 ? 'same' : `b${i}`, amountMinor: 10n }));
    expect(detectConcentration(rows).topBuyerShareBps).toBe(1500);
    expect(detectConcentration([]).triggered).toBe(false);
  });
});

describe('detectLateSurge (§8.2)', () => {
  const cutoffAt = new Date('2027-02-28T18:29:59Z');
  const old = new Date('2026-01-01T00:00:00Z');
  it('fires when > 30 % arrives in the last 6 h from accounts < 7 days old', () => {
    const late = new Date(cutoffAt.getTime() - 3_600_000);
    const fresh = new Date(late.getTime() - 86_400_000);
    const contributions = [
      { amountMinor: 69n, confirmedAt: new Date('2027-02-10T00:00:00Z'), buyerAccountCreatedAt: old },
      { amountMinor: 31n, confirmedAt: late, buyerAccountCreatedAt: fresh },
    ];
    expect(detectLateSurge({ cutoffAt, contributions })).toEqual({ triggered: true, surgeCapitalMinor: 31n, surgeShareBps: 3100 });
    const oldAccounts = contributions.map((c) => ({ ...c, buyerAccountCreatedAt: old }));
    expect(detectLateSurge({ cutoffAt, contributions: oldAccounts }).triggered).toBe(false);
  });
});

describe('progress visibility (Plan 03 D11)', () => {
  it('computes progress rounded down, uncapped', () => {
    expect(fundingProgressBps(1n, 3n)).toBe(3333);
    expect(fundingProgressBps(30n, 20n)).toBe(15_000);
    expect(fundingProgressBps(5n, 0n)).toBe(0);
  });
  it('is public from 10 % or 10 buyers and never hidden again', () => {
    expect(isProgressPublic({ committedCapitalMinor: 99n, targetCapitalMinor: 1000n, buyerCount: 9 })).toBe(false);
    expect(isProgressPublic({ committedCapitalMinor: 100n, targetCapitalMinor: 1000n, buyerCount: 1 })).toBe(true);
    expect(isProgressPublic({ committedCapitalMinor: 1n, targetCapitalMinor: 1000n, buyerCount: 10 })).toBe(true);
    expect(
      isProgressPublic({ committedCapitalMinor: 0n, targetCapitalMinor: 1000n, buyerCount: 0, progressPublicAt: new Date() }),
    ).toBe(true);
  });
});

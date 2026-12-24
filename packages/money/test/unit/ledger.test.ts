import { allocateMinor, computeNetProceeds } from '@hunchlabs/domain';
import { describe, expect, it } from 'vitest';

import {
  assertBalanced,
  balancesOf,
  captureJournal,
  chargebackLossJournal,
  chargebackRecoveryJournals,
  feeScheduleFor,
  gatewayFeeJournal,
  heldIdentityHolds,
  journalTotal,
  type JournalSpec,
  NO_DEDUCTIONS,
  refundJournal,
  reserveFundingJournal,
  totalDeductions,
  trancheReleaseJournals,
  UnbalancedJournalError,
} from '../../src/index.js';
import { testConfig } from './helpers.js';

const scope = { batchId: '00000000-0000-4000-8000-0000000000b1', organisationId: '00000000-0000-4000-8000-0000000000a1' };
const at = new Date('2026-12-24T10:00:00Z');
const sum = (j: JournalSpec) => j.entries.reduce((acc, e) => acc + e.amountMinor, 0n);

function expectBalanced(journals: JournalSpec[]): void {
  for (const journal of journals) {
    expect(journal.entries.length).toBeGreaterThanOrEqual(2);
    expect(sum(journal)).toBe(0n);
    expect(journal.entries.every((e) => e.amountMinor !== 0n)).toBe(true);
    expect(() => assertBalanced(journal)).not.toThrow();
  }
}

describe('journal builders (every money movement is a balanced journal)', () => {
  it('capture: Dr PROVIDER_CLEARING / Cr BUYER_LIABILITY, keyed per payment', () => {
    const j = captureJournal({ ...scope, preorderId: 'p1', paymentId: 'pay1', amountMinor: 49_000n, occurredAt: at });
    expectBalanced([j]);
    expect(j.idempotencyKey).toBe('capture:pay1');
    expect(j.type).toBe('PAYMENT_CAPTURED');
    expect(balancesOf([j]).get('PROVIDER_CLEARING')).toBe(49_000n);
    expect(balancesOf([j]).get('BUYER_LIABILITY')).toBe(-49_000n);
    expect(journalTotal(j)).toBe(49_000n);
    expect(() => captureJournal({ ...scope, paymentId: 'x', amountMinor: 0n, occurredAt: at })).toThrow(UnbalancedJournalError);
  });

  it('refund within the held liability reverses the capture exactly', () => {
    const capture = captureJournal({ ...scope, preorderId: 'p1', paymentId: 'pay1', amountMinor: 49_000n, occurredAt: at });
    const refund = refundJournal({ ...scope, preorderId: 'p1', refundId: 'r1', amountMinor: 49_000n, heldLiabilityMinor: 49_000n, occurredAt: at });
    expectBalanced([refund]);
    const balances = balancesOf([capture, refund]);
    expect(balances.get('PROVIDER_CLEARING')).toBe(0n);
    expect(balances.get('BUYER_LIABILITY')).toBe(0n);
    expect(balances.has('BUYER_PROTECTION_RESERVE')).toBe(false);
  });

  it('refund above the held liability draws the shortfall from the Buyer Protection reserve', () => {
    const refund = refundJournal({ ...scope, refundId: 'r2', amountMinor: 10_000n, heldLiabilityMinor: 3_001n, occurredAt: at });
    expectBalanced([refund]);
    const balances = balancesOf([refund]);
    expect(balances.get('BUYER_LIABILITY')).toBe(3_001n);
    expect(balances.get('PROVIDER_CLEARING')).toBe(-3_001n);
    expect(balances.get('BUYER_PROTECTION_RESERVE')).toBe(6_999n);
    expect(balances.get('PLATFORM_CASH')).toBe(-6_999n);
  });

  it('tranche release without deductions: BL → SP → PC, one journal', () => {
    const [release, ...rest] = trancheReleaseJournals({ ...scope, payoutId: 'po1', transferRef: 't1', grossMinor: 14_700n, occurredAt: at, tranche: 'A' });
    expect(rest).toHaveLength(0);
    expectBalanced([release as JournalSpec]);
    const balances = balancesOf([release as JournalSpec]);
    expect(balances.get('BUYER_LIABILITY')).toBe(14_700n);
    expect(balances.get('SELLER_PAYABLE')).toBe(0n);
    expect(balances.get('PROVIDER_CLEARING')).toBe(-14_700n);
  });

  it('tranche B with fees: revenue recognised, fee sweep and release; seller payable nets to zero', () => {
    const deductions = { successFeeMinor: 1_470_000n, gstOnFeeMinor: 264_600n, tcsMinor: 116_667n, tdsMinor: 23_333n };
    const journals = trancheReleaseJournals({ ...scope, payoutId: 'po2', transferRef: 't2', grossMinor: 9_800_000n, deductions, occurredAt: at, tranche: 'B' });
    expect(journals.map((j) => j.type)).toEqual(['REVENUE_RECOGNISED', 'REVERSAL', 'PAYOUT_RELEASED']);
    expectBalanced(journals);
    const b = balancesOf(journals);
    expect(b.get('BUYER_LIABILITY')).toBe(9_800_000n);
    expect(b.get('SELLER_PAYABLE')).toBe(0n);
    expect(b.get('PLATFORM_FEE_REVENUE')).toBe(-1_470_000n);
    expect(b.get('GST_OUTPUT_ON_FEE')).toBe(-264_600n);
    expect(b.get('TCS_PAYABLE')).toBe(-116_667n);
    expect(b.get('TDS_PAYABLE')).toBe(-23_333n);
    expect(b.get('PLATFORM_CASH')).toBe(totalDeductions(deductions));
    // Net paid out to the seller (₹79,254 in §6.6).
    expect(-(b.get('PROVIDER_CLEARING') ?? 0n) - totalDeductions(deductions)).toBe(7_925_400n);
  });

  it('rejects deductions above the released gross and negative deductions', () => {
    expect(() =>
      trancheReleaseJournals({ ...scope, payoutId: 'p', transferRef: 't', grossMinor: 100n, deductions: { ...NO_DEDUCTIONS, successFeeMinor: 101n }, occurredAt: at, tranche: 'B' }),
    ).toThrow(UnbalancedJournalError);
    expect(() =>
      trancheReleaseJournals({ ...scope, payoutId: 'p', transferRef: 't', grossMinor: 100n, deductions: { ...NO_DEDUCTIONS, tcsMinor: -1n }, occurredAt: at, tranche: 'B' }),
    ).toThrow(UnbalancedJournalError);
  });

  it('gateway fee, chargeback loss/recovery and reserve funding are balanced', () => {
    const journals = [
      gatewayFeeJournal({ ...scope, paymentId: 'pay1', feeMinor: 980n, taxMinor: 176n, occurredAt: at }),
      chargebackLossJournal({ ...scope, chargebackId: 'cb1', amountMinor: 49_000n, occurredAt: at }),
      chargebackLossJournal({ ...scope, chargebackId: 'cb2', amountMinor: 1n, occurredAt: at, recoverFromSeller: true }),
      ...chargebackRecoveryJournals({ ...scope, chargebackId: 'cb1', recoveredMinor: 44_100n, occurredAt: at }),
      reserveFundingJournal({ ...scope, payoutId: 'po1', amountMinor: 1_225n, occurredAt: at }),
    ];
    expectBalanced(journals);
    expect(journals.map((j) => j.idempotencyKey)).toEqual([
      'gateway-fee:pay1',
      'chargeback:cb1',
      'chargeback:cb2',
      'chargeback-reversal:cb1',
      'chargeback-liability:cb1',
      'reserve:00000000-0000-4000-8000-0000000000b1',
    ]);
    expect(balancesOf([journals[2] as JournalSpec]).get('SELLER_PAYABLE')).toBe(1n);
  });

  it('assertBalanced rejects one-sided, zero-line and unbalanced journals', () => {
    const base = captureJournal({ ...scope, paymentId: 'pay9', amountMinor: 10n, occurredAt: at });
    expect(() => assertBalanced({ ...base, entries: base.entries.slice(0, 1) })).toThrow(UnbalancedJournalError);
    expect(() => assertBalanced({ ...base, entries: [...base.entries, { ...base.entries[0]!, amountMinor: 0n }] })).toThrow(UnbalancedJournalError);
    expect(() => assertBalanced({ ...base, entries: [base.entries[0]!, { ...base.entries[1]!, amountMinor: -9n }] })).toThrow(UnbalancedJournalError);
  });
});

describe('I-2 held identity across a whole batch (PC = −(BL + SOH + SP))', () => {
  it('holds after capture, advance, fee sweep + dispatch release, refund and holdback', () => {
    const journals: JournalSpec[] = [];
    const check = () => expect(heldIdentityHolds(balancesOf(journals))).toBe(true);
    const totals = [49_000n, 49_000n, 98_000n];
    totals.forEach((amount, i) => journals.push(captureJournal({ ...scope, preorderId: `p${i}`, paymentId: `pay${i}`, amountMinor: amount, occurredAt: at })));
    check();
    // Tranche A (30 %) on the first two pre-orders.
    const tranches = totals.map((t) => allocateMinor(t, [3000, 6000, 1000]));
    tranches.slice(0, 2).forEach((t, i) => journals.push(...trancheReleaseJournals({ ...scope, preorderId: `p${i}`, payoutId: 'A', transferRef: `a${i}`, grossMinor: t[0] as bigint, occurredAt: at, tranche: 'A' })));
    check();
    // Refund of the third pre-order before dispatch (fully held).
    journals.push(refundJournal({ ...scope, preorderId: 'p2', refundId: 'r2', amountMinor: 98_000n, heldLiabilityMinor: 98_000n, occurredAt: at }));
    check();
    // Tranche B with fees for the remaining two.
    const proceeds = computeNetProceeds({ lines: [{ grossMinor: 98_000n, gstRateBps: 500 }], gstMode: 'REGULAR', schedule: feeScheduleFor(testConfig(), 600) });
    const weights = tranches.slice(0, 2).map((t) => t[1] as bigint);
    const fee = allocateMinor(proceeds.successFeeMinor, weights);
    const gst = allocateMinor(proceeds.gstOnFeeMinor, weights);
    const tcs = allocateMinor(proceeds.tcsMinor, weights);
    const tds = allocateMinor(proceeds.tdsMinor, weights);
    weights.forEach((w, i) =>
      journals.push(
        ...trancheReleaseJournals({
          ...scope,
          preorderId: `p${i}`,
          payoutId: 'B',
          transferRef: `b${i}`,
          grossMinor: w,
          deductions: { successFeeMinor: fee[i] as bigint, gstOnFeeMinor: gst[i] as bigint, tcsMinor: tcs[i] as bigint, tdsMinor: tds[i] as bigint },
          occurredAt: at,
          tranche: 'B',
        }),
      ),
    );
    check();
    tranches.slice(0, 2).forEach((t, i) => journals.push(...trancheReleaseJournals({ ...scope, preorderId: `p${i}`, payoutId: 'C', transferRef: `c${i}`, grossMinor: t[2] as bigint, occurredAt: at, tranche: 'C' })));
    check();
    const b = balancesOf(journals);
    // Everything held has been released or refunded: nothing is owed to buyers any more.
    expect(b.get('BUYER_LIABILITY') ?? 0n).toBe(0n);
    expect(b.get('PROVIDER_CLEARING') ?? 0n).toBe(0n);
    // Fees recognised once, to the paisa.
    expect(-(b.get('PLATFORM_FEE_REVENUE') ?? 0n)).toBe(proceeds.successFeeMinor);
    expect(-(b.get('TCS_PAYABLE') ?? 0n) - (b.get('TDS_PAYABLE') ?? 0n)).toBe(proceeds.tcsMinor + proceeds.tdsMinor);
  });
});

describe('allocation without rounding loss', () => {
  it.each([
    [1n, [1n, 1n, 1n]],
    [264_600n, [9_800n, 19_600n, 29_400n, 39_200n]],
    [116_667n, [3n, 3n, 3n]],
    [99_999_999n, [1n, 2n, 3n, 5n, 8n, 13n, 21n]],
  ])('allocateMinor(%s) sums exactly and never goes negative', (total, weights) => {
    const parts = allocateMinor(total, weights);
    expect(parts.reduce((a, p) => a + p, 0n)).toBe(total);
    expect(parts.every((p) => p >= 0n)).toBe(true);
  });

  it('tranche split of a pre-order is exact for any total', () => {
    for (const total of [1n, 7n, 49_000n, 12_345_679n]) {
      const [a = 0n, b = 0n, c = 0n] = allocateMinor(total, [3000, 6000, 1000]);
      expect(a + b + c).toBe(total);
    }
  });
});

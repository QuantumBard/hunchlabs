// @vitest-environment jsdom
import '../support/dom';
import { createElement } from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FundingProgress, progressBarWidthPct } from '@hunchlabs/ui';
import { batchPhase, batchStatusLabel, fromPriceMinor, isAcceptingPreorders, preorderDeadline, progressSummaryText } from '@/lib/public-data/batch-state';
import {
  aboutUnitsLabel,
  batchRuleSentence,
  bpsShareMinor,
  buyerReleaseSentence,
  dispatchSentence,
  holdSentence,
  refundSentence,
  returnPolicySummary,
  sellerCapSentence,
  sellerReleaseSentence,
} from '@/lib/public-data/claims';
import { isProgressVisible, updatedAgoLabel, wouldProgressBePublic } from '@/lib/public-data/progress';
import { BATCH } from './fixtures';

const BANNED = /escrow|guarantee|assured|invest|interest rate|returns? on|profit/i;

describe('claim sentences come from the batch terms', () => {
  const policy = BATCH.releasePolicy;

  it('states the refund promise verbatim with the real deadline', () => {
    expect(refundSentence(BATCH.cutoffAt)).toBe(
      "If the batch goal isn't met by 11:59 pm IST on 15 Jan 2027, we start a full refund to your original payment method within 24 hours. Your bank usually credits it within 5–7 working days.",
    );
    const earlyClose = { ...BATCH, closeAt: '2027-01-10T18:29:59.000Z' };
    expect(preorderDeadline(earlyClose)).toBe(earlyClose.closeAt);
    expect(refundSentence(preorderDeadline(earlyClose))).toContain('10 Jan 2027');
  });

  it('renders the rule, release and dispatch sentences from the numbers', () => {
    expect(batchRuleSentence(BATCH.targetCapitalMinor, BATCH.cutoffAt)).toBe(
      'This batch is made only if pre-orders reach the ₹1,50,000 goal by 11:59 pm IST on 15 Jan 2027.',
    );
    expect(buyerReleaseSentence(policy)).toBe(
      "When the goal is met, the maker can draw up to 30% to pay their supplier against a verified order. The rest is released only when your order ships (60%) and after delivery (10%). If the maker doesn't ship, you get a full refund: the held amount plus HunchLabs Buyer Protection for the rest (up to ₹5,000 per pre-order).",
    );
    expect(buyerReleaseSentence({ ...policy, advanceBps: 0, dispatchBps: 9000 })).toBe('The maker is paid only when your order ships.');
    expect(sellerReleaseSentence(policy, BATCH.targetCapitalMinor)).toContain('up to 30% (₹45,000)');
    expect(dispatchSentence(BATCH)).toBe(
      "Ships together between 25 Jan 2027 and 5 Feb 2027. If it hasn't shipped by 12 Feb 2027, you get a full refund.",
    );
    expect(sellerCapSentence(50_000_000)).toBe('Your current limit is ₹5,00,000 per batch.');
  });

  it('names the regulated partner only for held payments', () => {
    expect(holdSentence(policy)).toMatch(/^Your payment is held by our RBI-regulated payment partner\. /);
    const reserve = holdSentence(policy, 'RESERVE_THEN_PAY', 'Millet Co');
    expect(reserve).not.toMatch(/held by/);
    expect(reserve).toContain("Buyer Protection doesn't apply");
    expect(reserve).toContain('Millet Co');
  });

  it('never uses banned claims', () => {
    const sentences = [
      refundSentence(BATCH.cutoffAt),
      batchRuleSentence(BATCH.targetCapitalMinor, BATCH.cutoffAt),
      holdSentence(policy),
      holdSentence(policy, 'RESERVE_THEN_PAY'),
      buyerReleaseSentence({ ...policy, holdbackBps: 0, dispatchBps: 7000 }),
      sellerReleaseSentence(policy, BATCH.targetCapitalMinor),
      sellerReleaseSentence({ ...policy, advanceBps: 0, dispatchBps: 9000 }, BATCH.targetCapitalMinor),
      dispatchSentence(BATCH),
    ];
    for (const sentence of sentences) expect(sentence).not.toMatch(BANNED);
  });

  it('says "about N units" only when every tier has the same unit price', () => {
    expect(aboutUnitsLabel(BATCH.tiers, BATCH.targetCapitalMinor)).toBeNull();
    const uniform = [
      { priceMinor: 4900, unitsPerItem: 1 },
      { priceMinor: 49_000, unitsPerItem: 10 },
    ];
    expect(aboutUnitsLabel(uniform, BATCH.targetCapitalMinor)).toBe('about 3,062 units');
  });

  it('splits amounts half-up in integer paise', () => {
    expect(bpsShareMinor(15_000_000, 3000)).toBe(4_500_000);
    expect(bpsShareMinor(5, 5000)).toBe(3);
    expect(bpsShareMinor(1, 4999)).toBe(0);
    expect(returnPolicySummary('UNKNOWN')).toBe('Returns follow the policy in the batch terms.');
  });
});

describe('batch state', () => {
  const now = Date.parse('2027-01-10T00:00:00.000Z');

  it('accepts pre-orders only while live, open and before the deadline', () => {
    expect(batchPhase('LIVE')).toBe('open');
    expect(batchPhase('FAILED')).toBe('not_met');
    expect(isAcceptingPreorders(BATCH, now)).toBe(true);
    expect(isAcceptingPreorders(BATCH, Date.parse(BATCH.cutoffAt) + 1)).toBe(false);
    expect(isAcceptingPreorders({ ...BATCH, status: 'PAUSED' }, now)).toBe(false);
    expect(isAcceptingPreorders({ ...BATCH, opensAt: '2027-01-11T00:00:00.000Z' }, now)).toBe(false);
    expect(isAcceptingPreorders({ ...BATCH, tiers: BATCH.tiers.map((tier) => ({ ...tier, soldOut: true })) }, now)).toBe(false);
  });

  it('never labels a batch that takes no new pre-orders as taking them', () => {
    expect(batchStatusLabel('LIVE', { accepting: true })).toBe('Taking pre-orders');
    expect(batchStatusLabel('CLOSING')).toBe('Pre-orders closed');
    expect(batchStatusLabel('CLOSING', { accepting: false })).toBe('Pre-orders closed');
    expect(batchStatusLabel('LIVE', { accepting: false })).toBe('Pre-orders closed');
    expect(batchStatusLabel('LIVE', { accepting: false, soldOut: true })).toBe('Sold out');
    expect(batchStatusLabel('FUNDED')).toBe('Goal met · batch confirmed');
    expect(batchStatusLabel('PAUSED')).toBe('Paused');
  });

  it('quotes the lowest open tier price', () => {
    expect(fromPriceMinor(BATCH)).toBe(4900);
    const [single, ten] = BATCH.tiers;
    expect(fromPriceMinor({ ...BATCH, tiers: [{ ...single!, soldOut: true }, ten!] })).toBe(44_100);
  });
});

describe('progress visibility (10% of the goal or 10 buyers, then sticky)', () => {
  it('follows the API: null means hidden', () => {
    expect(isProgressVisible(null)).toBe(false);
    expect(isProgressVisible({ pctBps: 1200, committedCapitalMinor: 1_800_000, buyerCount: 12, remainingUnits: 100, soldOut: false })).toBe(true);
    expect(progressSummaryText(BATCH)).toBeNull();
    expect(
      progressSummaryText({ ...BATCH, progress: { pctBps: 1200, committedCapitalMinor: 1_800_000, buyerCount: 12, remainingUnits: 100, soldOut: false } }),
    ).toBe('₹18,000 of ₹1,50,000 goal · 12 buyers');
  });

  it('tells sellers when buyers will see progress', () => {
    expect(wouldProgressBePublic({ progressPublicAt: null, pctBps: 999, confirmedPreorderCount: 9 })).toBe(false);
    expect(wouldProgressBePublic({ progressPublicAt: null, pctBps: 1000, confirmedPreorderCount: 0 })).toBe(true);
    expect(wouldProgressBePublic({ progressPublicAt: null, pctBps: 0, confirmedPreorderCount: 10 })).toBe(true);
    expect(wouldProgressBePublic({ progressPublicAt: '2027-01-05T00:00:00.000Z', pctBps: 0, confirmedPreorderCount: 0 })).toBe(true);
    expect(updatedAgoLabel('2027-01-10T00:00:00.000Z', Date.parse('2027-01-10T00:12:00.000Z'))).toBe('Updated 12 min ago');
  });

  it('renders no bar or numbers while progress is hidden', () => {
    render(createElement(FundingProgress, { progress: null, targetCapitalMinor: BATCH.targetCapitalMinor }));
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByText(/Just opened/)).toBeTruthy();
    expect(screen.getByText('₹1,50,000')).toBeTruthy();
  });

  it('renders real numbers and a clamped bar once public', () => {
    render(
      createElement(FundingProgress, {
        progress: { pctBps: 12_500, committedCapitalMinor: 18_750_000, buyerCount: 1, remainingUnits: 0, soldOut: true },
        targetCapitalMinor: BATCH.targetCapitalMinor,
      }),
    );
    const bar = screen.getByRole('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('100');
    expect(screen.getByText('125%')).toBeTruthy();
    expect(screen.getByText(/1 buyer · Sold out/)).toBeTruthy();
    expect(progressBarWidthPct(-5)).toBe(0);
    expect(progressBarWidthPct(5050)).toBe(50.5);
  });
});

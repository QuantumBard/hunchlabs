import { describe, expect, it } from 'vitest';
import { formatBpsPercent, formatInr, groupIndianDigits, inrAccessibleLabel, minorToRupeeInput, parseInrToMinor } from '@hunchlabs/ui';
import {
  countdownParts,
  formatCountdown,
  formatCutoff,
  formatIstDate,
  formatIstDateRange,
  formatIstDateTime,
  istDateInputValue,
  istEndOfDayIso,
  istStartOfDayIso,
} from '@/lib/public-data/format';
import { slugify } from '@/components/seller/model/slug';

describe('INR money formatting (integer paise, Indian grouping)', () => {
  it('groups digits the Indian way', () => {
    expect(groupIndianDigits('999')).toBe('999');
    expect(groupIndianDigits('1000')).toBe('1,000');
    expect(groupIndianDigits('150000')).toBe('1,50,000');
    expect(groupIndianDigits('123456789')).toBe('12,34,56,789');
  });

  it('formats paise without floating point', () => {
    expect(formatInr(4900)).toBe('₹49');
    expect(formatInr(4950)).toBe('₹49.50');
    expect(formatInr(15_000_000)).toBe('₹1,50,000');
    expect(formatInr(-26_460)).toBe('−₹264.60');
    expect(formatInr(4950, { paise: 'never' })).toBe('₹50');
    expect(formatInr(4949, { paise: 'never' })).toBe('₹49');
    expect(formatInr(4900, { paise: 'always' })).toBe('₹49.00');
    expect(formatInr(0, { zeroAsFree: true })).toBe('Free');
    expect(formatInr(500, { signed: true })).toBe('+₹5');
    expect(formatInr(0.5)).toBe('₹—');
  });

  it('parses typed rupee amounts to paise and back', () => {
    expect(parseInrToMinor('1,50,000')).toBe(15_000_000);
    expect(parseInrToMinor('₹ 490.00')).toBe(49_000);
    expect(parseInrToMinor('49.5')).toBe(4950);
    expect(parseInrToMinor('Rs. 10')).toBe(1000);
    expect(parseInrToMinor('49.999')).toBeNull();
    expect(parseInrToMinor('-5')).toBeNull();
    expect(parseInrToMinor('abc')).toBeNull();
    expect(minorToRupeeInput(4950)).toBe('49.50');
    expect(minorToRupeeInput(4900)).toBe('49');
    expect(minorToRupeeInput(null)).toBe('');
  });

  it('reads amounts aloud for screen readers and shows bps as percent', () => {
    expect(inrAccessibleLabel(15_000_050)).toBe('1,50,000 rupees 50 paise');
    expect(formatBpsPercent(3000)).toBe('30%');
    expect(formatBpsPercent(2550)).toBe('25.5%');
    expect(formatBpsPercent(5)).toBe('0.05%');
    expect(formatBpsPercent(9999, { floor: true })).toBe('99%');
  });
});

describe('IST date formatting', () => {
  const cutoff = '2027-01-15T18:29:59.000Z';

  it('formats instants in India Standard Time', () => {
    expect(formatIstDate(cutoff)).toBe('15 Jan 2027');
    expect(formatIstDate(cutoff, { weekday: true })).toBe('Fri, 15 Jan 2027');
    expect(formatCutoff(cutoff)).toBe('11:59 pm IST on 15 Jan 2027');
    expect(formatIstDateTime('2027-01-15T06:30:00.000Z')).toBe('15 Jan 2027, 12:00 pm IST');
    expect(formatIstDate('not a date')).toBe('—');
  });

  it('converts IST calendar days to cutoff and start instants', () => {
    expect(istEndOfDayIso('2027-01-15')).toBe(cutoff);
    expect(istStartOfDayIso('2027-01-15')).toBe('2027-01-14T18:30:00.000Z');
    expect(istEndOfDayIso('2027-02-30')).toBeNull();
    expect(istEndOfDayIso('15/01/2027')).toBeNull();
    expect(istDateInputValue(cutoff)).toBe('2027-01-15');
  });

  it('formats date ranges compactly', () => {
    expect(formatIstDateRange('2027-03-03T00:00:00Z', '2027-03-10T00:00:00Z')).toBe('3–10 Mar 2027');
    expect(formatIstDateRange('2027-02-28T00:00:00Z', '2027-03-06T00:00:00Z')).toBe('28 Feb – 6 Mar 2027');
    expect(formatIstDateRange('2026-12-28T00:00:00Z', '2027-01-04T00:00:00Z')).toBe('28 Dec 2026 – 4 Jan 2027');
  });

  it('counts down to the real deadline only', () => {
    const deadline = Date.parse(cutoff);
    const threeDays = countdownParts(cutoff, deadline - ((3 * 24 + 4) * 60 + 5) * 60_000);
    expect(formatCountdown(threeDays)).toBe('3 days 4 hours left');
    expect(formatCountdown(countdownParts(cutoff, deadline - 90 * 60_000))).toBe('1 hour 30 min left');
    expect(formatCountdown(countdownParts(cutoff, deadline - 30_000))).toBe('Less than a minute left');
    const ended = countdownParts(cutoff, deadline + 1);
    expect(ended.ended).toBe(true);
    expect(formatCountdown(ended)).toBe('Closed');
  });
});

describe('slugify', () => {
  it('makes URL-safe brand and product slugs', () => {
    expect(slugify('Millet & Co. Foods')).toBe('millet-and-co-foods');
    expect(slugify('  Ragi   Chips!! ')).toBe('ragi-chips');
    expect(slugify('Café Nāṭya')).toBe('cafe-natya');
    expect(slugify('a'.repeat(80)).length).toBeLessThanOrEqual(64);
  });
});

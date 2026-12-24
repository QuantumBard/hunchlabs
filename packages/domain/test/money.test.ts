import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  allocateMinor,
  applyBps,
  bpsOf,
  divideRounded,
  DomainError,
  Money,
  type RoundingMode,
  splitGstByPlaceOfSupply,
  splitInclusiveTax,
} from '../src/index.js';

describe('divideRounded', () => {
  const cases: [bigint, bigint, RoundingMode, bigint][] = [
    [5n, 2n, 'HALF_UP', 3n],
    [-5n, 2n, 'HALF_UP', -3n],
    [5n, 2n, 'HALF_EVEN', 2n],
    [7n, 2n, 'HALF_EVEN', 4n],
    [-5n, 2n, 'HALF_EVEN', -2n],
    [29n, 10n, 'FLOOR', 2n],
    [-21n, 10n, 'FLOOR', -3n],
    [21n, 10n, 'CEIL', 3n],
    [-29n, 10n, 'CEIL', -2n],
    [24n, 10n, 'HALF_UP', 2n],
    [26n, 10n, 'HALF_EVEN', 3n],
    [10n, 5n, 'CEIL', 2n],
    [5n, -2n, 'HALF_UP', -3n],
  ];
  it.each(cases)('%s / %s (%s) = %s', (n, d, mode, expected) => {
    expect(divideRounded(n, d, mode)).toBe(expected);
  });

  it('rejects division by zero', () => {
    expect(() => divideRounded(1n, 0n)).toThrow(DomainError);
  });

  it('FLOOR ≤ exact ≤ CEIL and HALF_* within half a unit (property)', () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: -(10n ** 15n), max: 10n ** 15n }),
        fc.bigInt({ min: 1n, max: 10n ** 9n }),
        (n, d) => {
          const floor = divideRounded(n, d, 'FLOOR');
          const ceil = divideRounded(n, d, 'CEIL');
          expect(floor * d <= n).toBe(true);
          expect(ceil * d >= n).toBe(true);
          expect(ceil - floor <= 1n).toBe(true);
          for (const mode of ['HALF_UP', 'HALF_EVEN'] as const) {
            const r = divideRounded(n, d, mode);
            const diff = r * d - n;
            expect((diff < 0n ? -diff : diff) * 2n <= d).toBe(true);
          }
        },
      ),
    );
  });
});

describe('applyBps / bpsOf', () => {
  it('computes basis points with explicit rounding', () => {
    expect(applyBps(24_500_000n, 600)).toBe(1_470_000n);
    expect(applyBps(23_333_333n, 50)).toBe(116_667n);
    expect(applyBps(23_333_333n, 50, 'FLOOR')).toBe(116_666n);
    expect(applyBps(100n, 14_000)).toBe(140n);
  });
  it('rejects negative or non-integer bps', () => {
    expect(() => applyBps(100n, -1)).toThrow(DomainError);
    expect(() => applyBps(100n, 1.5)).toThrow(DomainError);
  });
  it('bpsOf rounds down and rejects a zero whole', () => {
    expect(bpsOf(1n, 3n)).toBe(3333);
    expect(bpsOf(2n, 3n, 'HALF_UP')).toBe(6667);
    expect(() => bpsOf(1n, 0n)).toThrow(DomainError);
  });
});

describe('allocateMinor (largest remainder)', () => {
  it('splits exactly and gives ties to the lower index', () => {
    expect(allocateMinor(100n, [1, 1, 1])).toEqual([34n, 33n, 33n]);
    expect(allocateMinor(24_500_000n, [5000, 4000, 1000])).toEqual([12_250_000n, 9_800_000n, 2_450_000n]);
    expect(allocateMinor(5n, [0, 1, 0])).toEqual([0n, 5n, 0n]);
    expect(allocateMinor(-100n, [1, 1, 1])).toEqual([-34n, -33n, -33n]);
  });
  it('rejects empty, negative and all-zero weights', () => {
    expect(() => allocateMinor(1n, [])).toThrow(DomainError);
    expect(() => allocateMinor(1n, [1, -1])).toThrow(DomainError);
    expect(() => allocateMinor(1n, [0, 0])).toThrow(DomainError);
  });
  it('preserves the total and stays within one paisa of the exact share (property)', () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: -(10n ** 12n), max: 10n ** 12n }),
        fc.array(fc.integer({ min: 0, max: 10_000 }), { minLength: 1, maxLength: 8 }).filter((ws) => ws.some((w) => w > 0)),
        (total, weights) => {
          const parts = allocateMinor(total, weights);
          expect(parts.reduce((a, b) => a + b, 0n)).toBe(total);
          const sum = BigInt(weights.reduce((a, b) => a + b, 0));
          parts.forEach((part, i) => {
            const w = BigInt(weights[i] ?? 0);
            if (w === 0n) expect(part).toBe(0n);
            const exactTimesSum = total * w;
            const diff = part * sum - exactTimesSum;
            expect((diff < 0n ? -diff : diff) < sum).toBe(true);
          });
        },
      ),
    );
  });
});

describe('splitInclusiveTax / splitGstByPlaceOfSupply', () => {
  it('matches the §6.6 example', () => {
    expect(splitInclusiveTax(24_500_000n, 500)).toEqual({ taxableMinor: 23_333_333n, taxMinor: 1_166_667n });
    expect(splitInclusiveTax(11_800n, 1800)).toEqual({ taxableMinor: 10_000n, taxMinor: 1_800n });
    expect(splitInclusiveTax(4_900n, 0)).toEqual({ taxableMinor: 4_900n, taxMinor: 0n });
  });
  it('taxable + tax = gross, tax ≥ 0 for gross ≥ 0 (property)', () => {
    fc.assert(
      fc.property(fc.bigInt({ min: 0n, max: 10n ** 13n }), fc.integer({ min: 0, max: 4000 }), (gross, rate) => {
        const { taxableMinor, taxMinor } = splitInclusiveTax(gross, rate);
        expect(taxableMinor + taxMinor).toBe(gross);
        expect(taxMinor >= 0n).toBe(true);
        expect(taxableMinor <= gross).toBe(true);
      }),
    );
  });
  it('splits intra-state into CGST/SGST (odd paisa to SGST) and inter-state into IGST', () => {
    expect(splitGstByPlaceOfSupply(264_601n, 'KA', 'ka')).toEqual({ cgstMinor: 132_300n, sgstMinor: 132_301n, igstMinor: 0n });
    expect(splitGstByPlaceOfSupply(264_600n, 'KA', 'MH')).toEqual({ cgstMinor: 0n, sgstMinor: 0n, igstMinor: 264_600n });
  });
  it('components always sum to the tax (property)', () => {
    fc.assert(
      fc.property(fc.bigInt({ min: 0n, max: 10n ** 12n }), fc.boolean(), (tax, same) => {
        const c = splitGstByPlaceOfSupply(tax, 'KA', same ? 'KA' : 'TN');
        expect(c.cgstMinor + c.sgstMinor + c.igstMinor).toBe(tax);
      }),
    );
  });
});

describe('Money', () => {
  it('keeps the original API', () => {
    const a = Money.fromMinor(4900);
    const b = Money.fromMinor(100n);
    expect(a.add(b).amountMinor).toBe(5000n);
    expect(a.subtract(b).amountMinor).toBe(4800n);
    expect(a.multiplyByInteger(10).amountMinor).toBe(49_000n);
    expect(Money.zero().isNegative()).toBe(false);
    expect(a.equals(Money.fromMinor(4900n))).toBe(true);
    expect(() => Money.fromMinor(1.5)).toThrow(DomainError);
    expect(() => a.multiplyByInteger(-1)).toThrow(DomainError);
    expect(() => a.add(Money.fromMinor(1, 'USD'))).toThrow(DomainError);
  });
  it('supports bps, allocation, tax extraction and comparisons', () => {
    const gross = Money.fromMinor(24_500_000n);
    expect(gross.percentBps(600).amountMinor).toBe(1_470_000n);
    expect(gross.allocate([5000, 4000, 1000]).map((m) => m.amountMinor)).toEqual([12_250_000n, 9_800_000n, 2_450_000n]);
    const { taxable, tax } = gross.extractInclusiveTax(500);
    expect(taxable.amountMinor).toBe(23_333_333n);
    expect(tax.amountMinor).toBe(1_166_667n);
    expect(gross.negate().isNegative()).toBe(true);
    expect(Money.zero().isZero()).toBe(true);
    expect(gross.compare(taxable)).toBe(1);
    expect(taxable.compare(gross)).toBe(-1);
    expect(gross.compare(Money.fromMinor(24_500_000))).toBe(0);
    expect(gross.toSafeNumber()).toBe(24_500_000);
    expect(() => Money.fromMinor(2n ** 60n).toSafeNumber()).toThrow(DomainError);
  });
});

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  assertConfirmTotal,
  type BatchTermsInput,
  batchTermsViolations,
  canonicalJson,
  CartValidationError,
  computeDispatchDeadlineAt,
  isEndOfDayIst,
  priceCart,
  type PricingTier,
  TotalMismatchError,
} from '../src/index.js';

const tiers: PricingTier[] = [
  { id: 'single', priceMinor: 4_900n, unitsPerItem: 1, maxQtyPerBuyer: 10, gstRateBps: 500 },
  { id: '10-pack', priceMinor: 49_000n, unitsPerItem: 10, maxQtyPerBuyer: 5, gstRateBps: 500 },
  { id: '20-pack', priceMinor: 94_000n, unitsPerItem: 20, maxQtyPerBuyer: 3, gstRateBps: 500 },
  { id: '50-pack', priceMinor: 225_000n, unitsPerItem: 50, maxQtyPerBuyer: 2, gstRateBps: 500 },
];

describe('priceCart (I-9, I-12)', () => {
  it('prices from tier rows', () => {
    const cart = priceCart({ tiers, lines: [{ tierId: '10-pack', quantity: 2 }, { tierId: 'single', quantity: 1 }], deliveryFeeMinor: 4_000n });
    expect(cart.itemsSubtotalMinor).toBe(102_900n);
    expect(cart.totalMinor).toBe(106_900n);
    expect(cart.units).toBe(21);
    expect(cart.lines[0]).toMatchObject({ lineTotalMinor: 98_000n, taxableMinor: 93_333n, taxMinor: 4_667n });
    expect(() => assertConfirmTotal(cart, 106_900n)).not.toThrow();
    expect(() => assertConfirmTotal(cart, 106_899n)).toThrow(TotalMismatchError);
  });

  it('reports every violation with the most significant code first', () => {
    try {
      priceCart({
        tiers,
        lines: [
          { tierId: '50-pack', quantity: 2 },
          { tierId: '50-pack', quantity: 1 },
          { tierId: 'ghost', quantity: 1 },
          { tierId: 'single', quantity: 0 },
        ],
        deliveryFeeMinor: 0n,
        buyerExistingQtyByTier: { '50-pack': 1 },
        buyerExistingUnits: 10,
        maxUnitsPerBuyer: 100,
        remainingUnits: 50,
        maxPreorderTotalMinor: 1_000_000n,
      });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(CartValidationError);
      const err = e as CartValidationError;
      expect(err.code).toBe('SOLD_OUT');
      expect(err.violations.map((v) => v.code)).toEqual([
        'PER_BUYER_LIMIT_EXCEEDED',
        'DUPLICATE_TIER',
        'UNKNOWN_TIER',
        'INVALID_QUANTITY',
        'PER_BUYER_LIMIT_EXCEEDED',
        'SOLD_OUT',
      ]);
    }
  });

  it('enforces the advance-batch pre-order cap', () => {
    expect(() =>
      priceCart({ tiers, lines: [{ tierId: '50-pack', quantity: 2 }], deliveryFeeMinor: 6_000n, maxPreorderTotalMinor: 450_000n }),
    ).toThrow(expect.objectContaining({ code: 'PREORDER_TOTAL_LIMIT_EXCEEDED' }));
  });

  it('keeps I-9 for any valid cart (property)', () => {
    fc.assert(
      fc.property(
        fc.subarray(tiers, { minLength: 1 }),
        fc.array(fc.integer({ min: 1, max: 2 }), { minLength: 4, maxLength: 4 }),
        fc.bigInt({ min: 0n, max: 10_000n }),
        (chosen, qtys, fee) => {
          const lines = chosen.map((t, i) => ({ tierId: t.id, quantity: qtys[i] ?? 1 }));
          const cart = priceCart({ tiers, lines, deliveryFeeMinor: fee });
          expect(cart.itemsSubtotalMinor).toBe(cart.lines.reduce((a, l) => a + l.lineTotalMinor, 0n));
          expect(cart.totalMinor).toBe(cart.itemsSubtotalMinor + cart.deliveryFeeMinor);
          for (const l of cart.lines) {
            expect(l.lineTotalMinor).toBe(l.unitPriceMinor * BigInt(l.quantity));
            expect(l.taxableMinor + l.taxMinor).toBe(l.lineTotalMinor);
          }
        },
      ),
    );
  });
});

const DAY = 86_400_000;
// Plan §5.1 millet pouch example.
const millet: BatchTermsInput = {
  targetCapitalMinor: 24_500_000n,
  sellerMaxBatchTargetMinor: 50_000_000n,
  moqUnits: 500,
  maxUnits: 750,
  maxUnitsPerBuyer: 100,
  tiers: [
    { priceMinor: 4_900n, mrpMinor: 5_000n, unitsPerItem: 1, maxQtyPerBuyer: 10 },
    { priceMinor: 49_000n, mrpMinor: 50_000n, unitsPerItem: 10, maxQtyPerBuyer: 5 },
    { priceMinor: 94_000n, mrpMinor: 100_000n, unitsPerItem: 20, maxQtyPerBuyer: 3 },
    { priceMinor: 225_000n, mrpMinor: 250_000n, unitsPerItem: 50, maxQtyPerBuyer: 2 },
  ],
  zones: [
    { code: 'KA', coveredStateCodes: ['KA'], deliveryFeeMinor: 0n },
    { code: 'MH', coveredStateCodes: ['MH'], deliveryFeeMinor: 4_000n },
  ],
  gstMode: 'REGULAR',
  sellerStateCode: 'KA',
  opensAt: new Date('2027-02-01T04:30:00Z'),
  cutoffAt: new Date('2027-02-28T18:29:59Z'),
  estProductionStartAt: new Date('2027-03-03T04:30:00Z'),
  estDispatchFrom: new Date('2027-03-20T04:30:00Z'),
  estDispatchBy: new Date('2027-03-31T18:29:59Z'),
  dispatchDeadlineAt: new Date('2027-04-07T18:29:59Z'),
};

describe('batchTermsViolations (§5.2)', () => {
  it('accepts the §5.1 example', () => {
    expect(batchTermsViolations(millet)).toEqual([]);
    expect(computeDispatchDeadlineAt(millet.estDispatchBy)).toEqual(millet.dispatchDeadlineAt);
    expect(isEndOfDayIst(millet.cutoffAt)).toBe(true);
  });

  it('flags I-10, I-11 and the date rules', () => {
    const codes = batchTermsViolations({
      ...millet,
      targetCapitalMinor: 60_000_000n,
      maxUnits: 1600,
      tiers: [{ priceMinor: 5_100n, mrpMinor: 5_000n, unitsPerItem: 1, maxQtyPerBuyer: 10 }],
      zones: [{ code: 'MH', coveredStateCodes: ['MH'], deliveryFeeMinor: 4_000n }],
      gstMode: 'UNREGISTERED_ENROLLED',
      cutoffAt: new Date(millet.opensAt.getTime() + 3 * DAY),
      estDispatchBy: new Date('2027-05-30T18:29:59Z'),
    }).map((v) => v.code);
    expect(codes).toEqual([
      'TARGET_ABOVE_SELLER_CAP',
      'MAX_UNITS_ABOVE_MOQ_MULTIPLE',
      'TIER_PRICE_ABOVE_MRP',
      'ZONE_OUTSIDE_HOME_STATE',
      'LIVE_WINDOW_TOO_SHORT',
      'CUTOFF_NOT_END_OF_DAY_IST',
      'PRODUCTION_START_TOO_LATE',
      'DISPATCH_TOO_LATE',
      'DISPATCH_DEADLINE_MISMATCH',
      'PLANNED_HOLDING_TOO_LONG',
    ]);
  });

  it('enforces target ≥ min tier price × 10 and the tier count', () => {
    expect(batchTermsViolations({ ...millet, targetCapitalMinor: 48_999n }).map((v) => v.code)).toEqual(['TARGET_BELOW_MIN_TIER_MULTIPLE']);
    expect(batchTermsViolations({ ...millet, tiers: [] }).map((v) => v.code)).toEqual(['TIER_COUNT_OUT_OF_RANGE']);
    expect(batchTermsViolations({ ...millet, maxPreorderTotalMinor: 200_000n }).map((v) => v.path)).toEqual(['tiers[3].priceMinor']);
  });
});

describe('canonicalJson (RFC 8785)', () => {
  it('sorts keys, drops whitespace and undefined members', () => {
    expect(canonicalJson({ b: 1, a: [true, null, 'x'], c: undefined, d: { z: 1.5, y: -0 } })).toBe(
      '{"a":[true,null,"x"],"b":1,"d":{"y":0,"z":1.5}}',
    );
    expect(canonicalJson({ amount: 24_500_000n, at: new Date('2027-02-28T18:29:59Z') })).toBe(
      '{"amount":"24500000","at":"2027-02-28T18:29:59.000Z"}',
    );
    expect(canonicalJson({ '€': 1, '\r': 2, '1': 3 })).toBe('{"\\r":2,"1":3,"€":1}');
  });
  it('rejects non-JSON values', () => {
    expect(() => canonicalJson({ a: Number.NaN })).toThrow();
    expect(() => canonicalJson([undefined])).toThrow();
    expect(() => canonicalJson(new Map())).toThrow();
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(() => canonicalJson(cyclic)).toThrow();
  });
  it('is stable across key order and round-trips through JSON.parse (property)', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (value) => {
        const once = canonicalJson(value);
        expect(canonicalJson(JSON.parse(once))).toBe(once);
        const reversed = JSON.parse(JSON.stringify(value), (_k, v: unknown) =>
          v !== null && typeof v === 'object' && !Array.isArray(v)
            ? Object.fromEntries(Object.entries(v as Record<string, unknown>).reverse())
            : v,
        ) as unknown;
        expect(canonicalJson(reversed)).toBe(once);
      }),
    );
  });
});

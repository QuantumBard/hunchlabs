import { DomainError } from './errors.js';

export type SupportedCurrency = 'INR' | 'USD';

/**
 * Rounding modes for integer division of minor units.
 *
 * Semantics (q = n / d as an exact rational):
 * - `HALF_UP`: nearest integer, ties away from zero (2.5 → 3, −2.5 → −3).
 * - `HALF_EVEN`: nearest integer, ties to the even neighbour (2.5 → 2, 3.5 → 4, −2.5 → −2).
 * - `FLOOR`: towards −∞ (2.9 → 2, −2.1 → −3).
 * - `CEIL`: towards +∞ (2.1 → 3, −2.9 → −2).
 */
export type RoundingMode = 'HALF_UP' | 'HALF_EVEN' | 'FLOOR' | 'CEIL';

export const BPS_DENOMINATOR = 10_000n;

function toBigIntInteger(value: bigint | number, label: string): bigint {
  if (typeof value === 'bigint') return value;
  if (!Number.isSafeInteger(value)) {
    throw new DomainError('INVALID_INTEGER', `${label} must be a safe integer.`);
  }
  return BigInt(value);
}

/** Integer division of `n` by `d` with explicit rounding. `d` must be non-zero. */
export function divideRounded(n: bigint, d: bigint, mode: RoundingMode = 'HALF_UP'): bigint {
  if (d === 0n) {
    throw new DomainError('DIVISION_BY_ZERO', 'Cannot divide by zero.');
  }
  let num = n;
  let den = d;
  if (den < 0n) {
    num = -num;
    den = -den;
  }
  const q = num / den; // truncates toward zero
  const r = num % den; // same sign as num
  if (r === 0n) return q;
  const sign = num < 0n ? -1n : 1n;
  const absR = r < 0n ? -r : r;
  switch (mode) {
    case 'FLOOR':
      return num < 0n ? q - 1n : q;
    case 'CEIL':
      return num > 0n ? q + 1n : q;
    case 'HALF_UP':
      return absR * 2n >= den ? q + sign : q;
    case 'HALF_EVEN': {
      const twice = absR * 2n;
      if (twice > den) return q + sign;
      if (twice < den) return q;
      const qAbs = q < 0n ? -q : q;
      return qAbs % 2n === 0n ? q : q + sign;
    }
    default: {
      const exhaustive: never = mode;
      throw new DomainError('INVALID_ROUNDING_MODE', `Unknown rounding mode ${String(exhaustive)}.`);
    }
  }
}

/**
 * `amount × bps / 10000` with explicit rounding. `bps` is a non-negative integer
 * (values above 10000 are allowed, e.g. 14000 bps = 1.4×).
 */
export function applyBps(amount: bigint, bps: number | bigint, mode: RoundingMode = 'HALF_UP'): bigint {
  const rate = toBigIntInteger(bps, 'Basis points');
  if (rate < 0n) {
    throw new DomainError('INVALID_BPS', 'Basis points must not be negative.');
  }
  return divideRounded(amount * rate, BPS_DENOMINATOR, mode);
}

/**
 * Share of `part` in `whole` expressed in basis points, rounded down by default
 * (progress and concentration figures must never be overstated). `whole` must be > 0.
 */
export function bpsOf(part: bigint, whole: bigint, mode: RoundingMode = 'FLOOR'): number {
  if (whole <= 0n) {
    throw new DomainError('INVALID_DENOMINATOR', 'The whole must be greater than zero.');
  }
  return Number(divideRounded(part * BPS_DENOMINATOR, whole, mode));
}

/**
 * Splits `total` proportionally to integer `weights` without rounding loss
 * (largest-remainder method). The result always sums to `total`; ties in the
 * remainder go to the lower index; zero weights always receive 0. A negative
 * total is allocated by magnitude and negated.
 */
export function allocateMinor(total: bigint, weights: readonly (bigint | number)[]): bigint[] {
  if (weights.length === 0) {
    throw new DomainError('INVALID_ALLOCATION', 'At least one weight is required.');
  }
  const ws = weights.map((w, i) => {
    const value = toBigIntInteger(w, `Weight ${i}`);
    if (value < 0n) {
      throw new DomainError('INVALID_ALLOCATION', 'Weights must not be negative.');
    }
    return value;
  });
  const weightSum = ws.reduce((acc, w) => acc + w, 0n);
  if (weightSum === 0n) {
    throw new DomainError('INVALID_ALLOCATION', 'At least one weight must be greater than zero.');
  }
  const negative = total < 0n;
  const magnitude = negative ? -total : total;

  const base = ws.map((w) => (magnitude * w) / weightSum);
  const remainders = ws.map((w, index) => ({ index, remainder: (magnitude * w) % weightSum }));
  let leftover = magnitude - base.reduce((acc, b) => acc + b, 0n);

  remainders.sort((a, b) => {
    if (a.remainder === b.remainder) return a.index - b.index;
    return a.remainder > b.remainder ? -1 : 1;
  });
  for (const { index } of remainders) {
    if (leftover === 0n) break;
    base[index] = (base[index] ?? 0n) + 1n;
    leftover -= 1n;
  }
  return negative ? base.map((b) => -b) : base;
}

export interface InclusiveTaxSplit {
  taxableMinor: bigint;
  taxMinor: bigint;
}

/**
 * Splits a GST-inclusive gross amount into taxable value and tax:
 * `taxable = round(gross × 10000 / (10000 + rateBps))`, `tax = gross − taxable`,
 * so `taxable + tax === gross` always holds.
 */
export function splitInclusiveTax(
  grossMinor: bigint,
  rateBps: number | bigint,
  mode: RoundingMode = 'HALF_UP',
): InclusiveTaxSplit {
  const rate = toBigIntInteger(rateBps, 'Tax rate');
  if (rate < 0n) {
    throw new DomainError('INVALID_BPS', 'Tax rate must not be negative.');
  }
  const taxableMinor = divideRounded(grossMinor * BPS_DENOMINATOR, BPS_DENOMINATOR + rate, mode);
  return { taxableMinor, taxMinor: grossMinor - taxableMinor };
}

export interface GstComponents {
  cgstMinor: bigint;
  sgstMinor: bigint;
  igstMinor: bigint;
}

/**
 * Splits a GST amount by place of supply. Intra-state (same state code) → CGST + SGST
 * in equal halves; an odd paisa goes to SGST (deterministic, documented choice).
 * Inter-state → IGST only. State codes compare case-insensitively.
 */
export function splitGstByPlaceOfSupply(
  taxMinor: bigint,
  supplierStateCode: string,
  placeOfSupplyStateCode: string,
): GstComponents {
  if (supplierStateCode.trim().toUpperCase() === placeOfSupplyStateCode.trim().toUpperCase()) {
    const cgstMinor = divideRounded(taxMinor, 2n, 'FLOOR');
    return { cgstMinor, sgstMinor: taxMinor - cgstMinor, igstMinor: 0n };
  }
  return { cgstMinor: 0n, sgstMinor: 0n, igstMinor: taxMinor };
}

/**
 * Immutable monetary value represented strictly in integer minor units
 * (e.g., paise for INR). Never uses JavaScript floating-point math for money.
 */
export class Money {
  private constructor(
    public readonly amountMinor: bigint,
    public readonly currency: SupportedCurrency,
  ) {}

  static fromMinor(amountMinor: bigint | number, currency: SupportedCurrency = 'INR'): Money {
    if (typeof amountMinor === 'number') {
      if (!Number.isSafeInteger(amountMinor)) {
        throw new DomainError('INVALID_MONEY_AMOUNT', 'Monetary minor amount must be a safe integer.');
      }
      return new Money(BigInt(amountMinor), currency);
    }
    return new Money(amountMinor, currency);
  }

  static zero(currency: SupportedCurrency = 'INR'): Money {
    return new Money(0n, currency);
  }

  add(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.amountMinor + other.amountMinor, this.currency);
  }

  subtract(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.amountMinor - other.amountMinor, this.currency);
  }

  multiplyByInteger(quantity: number): Money {
    if (!Number.isSafeInteger(quantity) || quantity < 0) {
      throw new DomainError('INVALID_QUANTITY', 'Quantity must be a non-negative safe integer.');
    }
    return new Money(this.amountMinor * BigInt(quantity), this.currency);
  }

  /** `this × bps / 10000` with explicit rounding (default HALF_UP). */
  percentBps(bps: number | bigint, rounding: RoundingMode = 'HALF_UP'): Money {
    return new Money(applyBps(this.amountMinor, bps, rounding), this.currency);
  }

  /** Proportional split without rounding loss (see {@link allocateMinor}). */
  allocate(weights: readonly (bigint | number)[]): Money[] {
    return allocateMinor(this.amountMinor, weights).map((part) => new Money(part, this.currency));
  }

  /** Treats this amount as GST-inclusive and extracts taxable value and tax. */
  extractInclusiveTax(rateBps: number | bigint, rounding: RoundingMode = 'HALF_UP'): {
    taxable: Money;
    tax: Money;
  } {
    const split = splitInclusiveTax(this.amountMinor, rateBps, rounding);
    return {
      taxable: new Money(split.taxableMinor, this.currency),
      tax: new Money(split.taxMinor, this.currency),
    };
  }

  negate(): Money {
    return new Money(-this.amountMinor, this.currency);
  }

  isNegative(): boolean {
    return this.amountMinor < 0n;
  }

  isZero(): boolean {
    return this.amountMinor === 0n;
  }

  /** −1, 0 or 1. Throws on currency mismatch. */
  compare(other: Money): -1 | 0 | 1 {
    this.assertSameCurrency(other);
    if (this.amountMinor === other.amountMinor) return 0;
    return this.amountMinor < other.amountMinor ? -1 : 1;
  }

  equals(other: Money): boolean {
    return this.currency === other.currency && this.amountMinor === other.amountMinor;
  }

  /** Converts to a JS number for JSON transport; throws outside the safe-integer range. */
  toSafeNumber(): number {
    const asNumber = Number(this.amountMinor);
    if (!Number.isSafeInteger(asNumber)) {
      throw new DomainError('UNSAFE_MONEY_AMOUNT', 'Monetary amount exceeds the safe integer range.');
    }
    return asNumber;
  }

  private assertSameCurrency(other: Money): void {
    if (this.currency !== other.currency) {
      throw new DomainError(
        'CURRENCY_MISMATCH',
        `Cannot combine ${this.currency} with ${other.currency}.`,
      );
    }
  }
}

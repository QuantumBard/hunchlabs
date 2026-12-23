import { DomainError } from './errors.js';

export type SupportedCurrency = 'INR' | 'USD';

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

  isNegative(): boolean {
    return this.amountMinor < 0n;
  }

  equals(other: Money): boolean {
    return this.currency === other.currency && this.amountMinor === other.amountMinor;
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

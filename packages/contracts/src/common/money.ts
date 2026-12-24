import { z } from 'zod';

export const currencyCodeSchema = z.enum(['INR', 'USD']).default('INR');
export type CurrencyCode = z.infer<typeof currencyCodeSchema>;

/**
 * Monetary amount in integer minor units (paise for INR). May be negative
 * (adjustments, ledger entries). Use {@link nonNegativeMoneyMinorSchema} for
 * prices, totals and anything a client can submit.
 *
 * Transport type is a JSON number; the database stores BIGINT. Values stay
 * within Number.MAX_SAFE_INTEGER (≈ ₹90 trillion), which is enforced here.
 */
export const moneyMinorSchema = z
  .number()
  .int()
  .refine((value) => Number.isSafeInteger(value), 'Amount must be a safe integer');

/** Non-negative monetary amount in integer minor units (prices, totals, fees). */
export const nonNegativeMoneyMinorSchema = moneyMinorSchema.refine(
  (value) => value >= 0,
  'Amount must not be negative',
);

/** Strictly positive monetary amount in integer minor units (payments, refunds). */
export const positiveMoneyMinorSchema = moneyMinorSchema.refine(
  (value) => value > 0,
  'Amount must be greater than zero',
);

/** Integer basis points, 0–10000 (18 % = 1800). No floats in money or tax paths. */
export const bpsSchema = z.number().int().min(0).max(10_000);
export type Bps = z.infer<typeof bpsSchema>;

export const moneySchema = z.object({
  amountMinor: moneyMinorSchema,
  currency: currencyCodeSchema,
});

export type MoneyDto = z.infer<typeof moneySchema>;

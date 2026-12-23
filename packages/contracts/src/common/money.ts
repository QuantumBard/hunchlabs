import { z } from 'zod';

export const currencyCodeSchema = z.enum(['INR', 'USD']).default('INR');
export type CurrencyCode = z.infer<typeof currencyCodeSchema>;

/** Monetary amount stored strictly in integer minor units (e.g., paise for INR). */
export const moneyMinorSchema = z.number().int();

export const moneySchema = z.object({
  amountMinor: moneyMinorSchema,
  currency: currencyCodeSchema,
});

export type MoneyDto = z.infer<typeof moneySchema>;

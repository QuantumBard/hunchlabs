import { z } from 'zod';
import { currencyCodeSchema, moneyMinorSchema } from '../common/money.js';

export const paymentStatusSchema = z.enum([
  'CREATED',
  'PENDING',
  'SUCCEEDED',
  'FAILED',
  'REFUNDED',
  'DISPUTED',
]);
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;

export const checkoutSessionSchema = z.object({
  orderId: z.string().uuid(),
  paymentId: z.string().uuid(),
  checkoutProvider: z.string(),
  checkoutUrl: z.string().url(),
  amountMinor: moneyMinorSchema,
  currency: currencyCodeSchema,
  expiresAt: z.string().datetime(),
});
export type CheckoutSessionDto = z.infer<typeof checkoutSessionSchema>;

import { z } from 'zod';
import { currencyCodeSchema, moneyMinorSchema } from '../common/money.js';

export const orderStatusSchema = z.enum([
  'PENDING_PAYMENT',
  'PAID',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
  'PAYMENT_FAILED',
  'CANCELLED',
]);
export type OrderStatus = z.infer<typeof orderStatusSchema>;

export const campaignOrderSchema = z.object({
  id: z.string().uuid(),
  orderNumber: z.string(),
  organisationId: z.string().uuid(),
  campaignId: z.string().uuid(),
  quoteId: z.string().uuid(),
  status: orderStatusSchema,
  currency: currencyCodeSchema,
  subtotalMinor: moneyMinorSchema,
  taxMinor: moneyMinorSchema,
  totalMinor: moneyMinorSchema,
  paidMinor: moneyMinorSchema,
  refundedMinor: moneyMinorSchema,
  createdAt: z.string().datetime(),
});
export type CampaignOrderDto = z.infer<typeof campaignOrderSchema>;

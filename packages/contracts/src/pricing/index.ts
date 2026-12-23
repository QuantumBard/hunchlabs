import { z } from 'zod';
import { currencyCodeSchema, moneyMinorSchema } from '../common/money.js';
import { recruitmentSourceSchema } from '../campaigns/index.js';
import { audienceDefinitionV1Schema } from '../audience/index.js';

export const quoteStatusSchema = z.enum([
  'DRAFT',
  'ISSUED',
  'ACCEPTED',
  'EXPIRED',
  'SUPERSEDED',
  'CANCELLED',
]);
export type QuoteStatus = z.infer<typeof quoteStatusSchema>;

export const quoteLineTypeSchema = z.enum([
  'PLATFORM_FEE',
  'EXPERT_SERVICE',
  'PANEL_RECRUITMENT',
  'RESPONDENT_INCENTIVE',
  'QUALITY_OPERATIONS',
  'ADD_ON',
  'DISCOUNT',
  'TAX',
  'OTHER',
]);

export const estimateRequestSchema = z.object({
  recruitmentSource: recruitmentSourceSchema,
  targetCompletes: z.number().int().min(1).max(10000),
  audienceDefinition: audienceDefinitionV1Schema.optional(),
  estimatedDurationMinutes: z.number().int().min(1).max(60).default(5),
  requestedAddOns: z.array(z.string().min(1)).max(10).default([]),
});
export type EstimateRequest = z.infer<typeof estimateRequestSchema>;

export const quoteLineItemSchema = z.object({
  code: z.string(),
  lineType: quoteLineTypeSchema,
  description: z.string(),
  quantity: z.number().int().positive(),
  unitPriceMinor: moneyMinorSchema,
  lineTotalMinor: moneyMinorSchema,
});

export const estimateResponseSchema = z.object({
  estimateId: z.string().uuid(),
  currency: currencyCodeSchema,
  isIndicative: z.literal(true),
  feasibility: z.enum(['LIKELY', 'MODERATE', 'LOW', 'MANUAL_REVIEW']),
  lineItems: z.array(quoteLineItemSchema),
  subtotalMinor: moneyMinorSchema,
  tax: z.object({
    status: z.enum(['CALCULATED_AT_QUOTE', 'INCLUDED']),
    amountMinor: moneyMinorSchema.nullable(),
  }),
  totalMinor: moneyMinorSchema.nullable(),
  notes: z.array(z.string()),
  expiresAt: z.string().datetime(),
});
export type EstimateResponse = z.infer<typeof estimateResponseSchema>;

export const createQuoteSchema = z.object({
  estimateId: z.string().uuid().optional(),
  acceptedTermsVersion: z.string().min(1),
});
export type CreateQuoteInput = z.infer<typeof createQuoteSchema>;

export const acceptQuoteSchema = z.object({
  confirmTotalMinor: moneyMinorSchema,
  currency: currencyCodeSchema,
});
export type AcceptQuoteInput = z.infer<typeof acceptQuoteSchema>;

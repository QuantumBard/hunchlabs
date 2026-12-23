import { z } from 'zod';

/** Server-side allow-listed audience fields (no arbitrary SQL/Prisma filters). */
export const audienceFieldSchema = z.enum([
  'ageBand',
  'stateCode',
  'cityId',
  'language',
  'interest',
  'segmentKey',
]);

export const audienceOperatorSchema = z.enum(['eq', 'in', 'not_in']);

export const audienceRuleSchema = z.object({
  field: audienceFieldSchema,
  operator: audienceOperatorSchema,
  value: z.union([z.string().min(1), z.array(z.string().min(1)).min(1).max(50)]),
});

export const audienceQuotaBucketSchema = z.object({
  value: z.string().min(1),
  target: z.number().int().min(1).max(10000),
});

export const audienceQuotaSchema = z.object({
  field: audienceFieldSchema,
  buckets: z.array(audienceQuotaBucketSchema).min(1),
});

export const audienceDefinitionV1Schema = z.object({
  schemaVersion: z.literal(1),
  match: z.enum(['all', 'any']).default('all'),
  rules: z.array(audienceRuleSchema).max(20).default([]),
  quotas: z.array(audienceQuotaSchema).max(5).default([]),
});

export type AudienceDefinitionV1 = z.infer<typeof audienceDefinitionV1Schema>;

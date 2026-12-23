import { z } from 'zod';

export const questionTypeSchema = z.enum([
  'SHORT_TEXT',
  'LONG_TEXT',
  'SINGLE_CHOICE',
  'MULTIPLE_CHOICE',
  'DROPDOWN',
  'RATING',
  'RANKING',
  'IMAGE_CHOICE',
  'NUMERIC',
  'DATE',
  'CONSENT',
  'PRICE_TEST',
]);

export const questionOptionSchema = z.object({
  key: z.string().min(1).max(64),
  label: z.string().min(1).max(240),
  assetId: z.string().uuid().optional(),
  altText: z.string().max(240).optional(),
});

export const questionDefinitionSchema = z.object({
  key: z.string().min(1).max(64).regex(/^[a-z0-9_]+$/),
  type: questionTypeSchema,
  required: z.boolean().default(true),
  title: z.string().min(1).max(500),
  description: z.string().max(1000).optional(),
  options: z.array(questionOptionSchema).optional(),
  validation: z
    .object({
      minLength: z.number().int().nonnegative().optional(),
      maxLength: z.number().int().positive().optional(),
      min: z.number().optional(),
      max: z.number().optional(),
      minSelections: z.number().int().nonnegative().optional(),
      maxSelections: z.number().int().positive().optional(),
    })
    .optional(),
});

export const experimentSectionSchema = z.object({
  key: z.string().min(1).max(64),
  title: z.string().min(1).max(160),
  questions: z.array(questionDefinitionSchema).min(1),
});

/** Versioned experiment definition JSONB contract (schemaVersion: 1). */
export const experimentDefinitionV1Schema = z.object({
  schemaVersion: z.literal(1),
  locale: z.string().default('en-IN'),
  settings: z
    .object({
      estimatedMinutes: z.number().int().min(1).max(60).default(5),
      allowResume: z.boolean().default(true),
      randomiseQuestionOrder: z.boolean().default(false),
      oneResponsePerUser: z.boolean().default(true),
    })
    .default({}),
  sections: z.array(experimentSectionSchema).min(1),
});

export type ExperimentDefinitionV1 = z.infer<typeof experimentDefinitionV1Schema>;

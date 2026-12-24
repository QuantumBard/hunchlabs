import { z } from 'zod';
import { partyDeclarationSchema } from './common.js';

/** One size row with measurements in centimetres (LM Rule 26(f), Plan 02 §4.3). */
export const sizeChartRowSchema = z
  .object({
    size: z.string().trim().min(1).max(16),
    /** e.g. `{ chest: 96, length: 70 }` in cm. */
    measurementsCm: z.record(z.string().min(1).max(32), z.number().positive().max(500)),
  })
  .strict();

export const fibreCompositionSchema = z
  .array(
    z.object({ fibre: z.string().trim().min(2).max(40), percent: z.number().int().min(1).max(100) }).strict(),
  )
  .min(1)
  .max(6)
  .refine((parts) => parts.reduce((sum, p) => sum + p.percent, 0) === 100, 'Fibre percentages must sum to 100');

/** Compliance attributes for apparel (`apparel@1`). */
export const apparelComplianceSchema = partyDeclarationSchema
  .extend({
    sizeChart: z.array(sizeChartRowSchema).min(1).max(20),
    fibreComposition: fibreCompositionSchema,
    careInstructions: z.string().trim().min(3).max(300),
    returnPolicyCode: z.enum(['APPAREL_DEFECT_7D', 'APPAREL_RETURN_14D']),
  })
  .strict();
export type ApparelCompliance = z.infer<typeof apparelComplianceSchema>;

import { z } from 'zod';
import { fibreCompositionSchema } from './apparel.js';
import { partyDeclarationSchema } from './common.js';

/** Compliance attributes for non-electrical home goods (`home_nonelectrical@1`, public beta). */
export const homeNonElectricalComplianceSchema = partyDeclarationSchema
  .extend({
    material: z.string().trim().min(2).max(200),
    /** Where relevant (LM 6(1)(f)). */
    dimensionsMm: z
      .object({
        length: z.number().int().positive(),
        width: z.number().int().positive(),
        height: z.number().int().positive(),
      })
      .strict()
      .optional(),
    warnings: z.string().trim().max(500).optional(),
    isTextile: z.boolean().default(false),
    /** Required for textiles. */
    fibreComposition: fibreCompositionSchema.optional(),
    careInstructions: z.string().trim().max(300).optional(),
    /** BIS R-number / licence when a Quality Control Order applies (conditional). */
    bisRNumber: z.string().trim().max(40).optional(),
    returnPolicyCode: z.enum(['HOME_DAMAGE_48H', 'HOME_RETURN_7D']),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.isTextile) {
      if (!value.fibreComposition) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['fibreComposition'], message: 'Required for textiles' });
      }
      if (!value.careInstructions) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['careInstructions'], message: 'Required for textiles' });
      }
    }
  });
export type HomeNonElectricalCompliance = z.infer<typeof homeNonElectricalComplianceSchema>;

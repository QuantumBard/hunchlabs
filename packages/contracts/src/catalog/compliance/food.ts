import { z } from 'zod';
import { fssaiSchema } from '../../common/india.js';
import { partyDeclarationSchema } from './common.js';

/** Minimum declared shelf life for MVP food listings (Plan 02 §4.3/§4.4). */
export const FOOD_MIN_SHELF_LIFE_DAYS = 90;

const grams = z.number().min(0).max(1000);

/** Nutrition per 100 g / 100 ml (FSS Labelling & Display Regulations 2020). Non-money, decimals allowed. */
export const nutritionPer100Schema = z
  .object({
    basis: z.enum(['PER_100G', 'PER_100ML']),
    energyKcal: z.number().min(0).max(1000),
    proteinG: grams,
    carbohydrateG: grams,
    totalSugarsG: grams,
    addedSugarsG: grams,
    totalFatG: grams,
    saturatedFatG: grams,
    transFatG: grams,
    sodiumMg: z.number().min(0).max(100_000),
  })
  .strict();
export type NutritionPer100 = z.infer<typeof nutritionPer100Schema>;

/** Compliance attributes for shelf-stable packaged food & beverage (`food_packaged@1`, Plan 02 §4.3). */
export const foodPackagedComplianceSchema = partyDeclarationSchema
  .extend({
    /** Seller/brand-owner FSSAI number; must match a `ComplianceLicence` valid to ≥ dispatch + 90 d (checked server-side). */
    fssaiLicenceNumber: fssaiSchema,
    /** Co-packer's FSSAI number when manufactured by a third party. */
    manufacturerFssaiLicenceNumber: fssaiSchema.optional(),
    ingredients: z.array(z.string().trim().min(1).max(120)).min(1).max(60),
    allergens: z.array(z.string().trim().min(1).max(60)).max(20),
    vegMark: z.enum(['VEG', 'NON_VEG']),
    nutrition: nutritionPer100Schema,
    storageInstructions: z.string().trim().min(3).max(300),
    /** Declared period, never a date (goods not yet made): "Best before 6 months from manufacture". */
    bestBeforeText: z.string().trim().min(3).max(120),
    shelfLifeDays: z.number().int().min(FOOD_MIN_SHELF_LIFE_DAYS).max(3650),
    returnPolicyCode: z.literal('FOOD_DAMAGE_ONLY_48H'),
  })
  .strict();
export type FoodPackagedCompliance = z.infer<typeof foodPackagedComplianceSchema>;

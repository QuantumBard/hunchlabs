import { z } from 'zod';
import { countryCodeSchema } from '../../common/india.js';
import { emailSchema, phoneE164Schema } from '../../common/primitives.js';

/**
 * Return/refund policy codes rendered as platform-standard texts (Plan 02 §4.3,
 * D-12). §5.1's example `FOOD_NO_RETURN_DAMAGE_ONLY_48H` is the same policy as
 * §4.3's `FOOD_DAMAGE_ONLY_48H`; the §4.3 spelling is canonical.
 */
export const returnPolicyCodeSchema = z.enum([
  'FOOD_DAMAGE_ONLY_48H',
  'APPAREL_DEFECT_7D',
  'APPAREL_RETURN_14D',
  'HOME_DAMAGE_48H',
  'HOME_RETURN_7D',
]);
export type ReturnPolicyCode = z.infer<typeof returnPolicyCodeSchema>;

/** Platform refund policy text bound into the immutable terms (funding failure, cancellation, delay). */
export const refundPolicyCodeSchema = z.enum(['PLATFORM_STANDARD_V1']);
export type RefundPolicyCode = z.infer<typeof refundPolicyCodeSchema>;

/** Manufacturer / packer / marketer identity and consumer care (LM r. 6(10), CPA s.86 mitigation). */
export const partyDeclarationSchema = z
  .object({
    manufacturerName: z.string().trim().min(2).max(200),
    manufacturerAddress: z.string().trim().min(5).max(500),
    packerName: z.string().trim().max(200).optional(),
    packerAddress: z.string().trim().max(500).optional(),
    marketerName: z.string().trim().max(200).optional(),
    marketerAddress: z.string().trim().max(500).optional(),
    consumerCareEmail: emailSchema,
    consumerCarePhoneE164: phoneE164Schema,
    /** MVP: `IN` only (Plan 02 §4.1). */
    countryOfOrigin: countryCodeSchema.refine((c) => c === 'IN', 'Only Indian-origin goods in the MVP'),
  })
  .strict();
export type PartyDeclaration = z.infer<typeof partyDeclarationSchema>;

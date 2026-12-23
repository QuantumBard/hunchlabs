import { z } from 'zod';

export const campaignObjectiveSchema = z.enum([
  'PROBLEM_DISCOVERY',
  'CONCEPT_TEST',
  'PACKAGING_TEST',
  'FEATURE_PRIORITISATION',
  'PRICE_ACCEPTANCE',
  'MESSAGE_TEST',
]);

export const researchMethodSchema = z.enum(['SURVEY']);

export const recruitmentSourceSchema = z.enum([
  'BYOA',
  'HUNCHLABS_PANEL',
  'PARTNER_PANEL',
  'MIXED',
]);

export const campaignStatusSchema = z.enum([
  'DRAFT',
  'SUBMITTED',
  'IN_REVIEW',
  'CHANGES_REQUESTED',
  'APPROVED',
  'REJECTED',
  'SCHEDULED',
  'LIVE',
  'PAUSED',
  'COMPLETED',
  'CANCELLED',
]);
export type CampaignStatus = z.infer<typeof campaignStatusSchema>;

export const createCampaignSchema = z.object({
  name: z.string().min(2).max(160),
  objective: campaignObjectiveSchema,
  researchMethod: researchMethodSchema.default('SURVEY'),
  recruitmentSource: recruitmentSourceSchema.default('BYOA'),
  targetCompletes: z.number().int().min(1).max(10000),
  startsAt: z.string().datetime().optional(),
  endsAt: z.string().datetime().optional(),
});

export type CreateCampaignInput = z.infer<typeof createCampaignSchema>;

export const updateCampaignDraftSchema = createCampaignSchema.partial();
export type UpdateCampaignDraftInput = z.infer<typeof updateCampaignDraftSchema>;

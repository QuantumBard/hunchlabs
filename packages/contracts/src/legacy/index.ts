/**
 * @deprecated Research-concept contracts (projects, campaigns, panels, reports).
 *
 * The platform pivoted to all-or-nothing pre-orders and the API no longer serves any of these
 * shapes. They remain only because the mock UI in apps/web (lib/mock-service.ts,
 * lib/demo-types.ts, workspace screens) and packages/api-client still import them. Delete this
 * module together with those screens (Plan 02 §16 web migration). Do not use in new code.
 */
import { z } from 'zod';

/** @deprecated Research-era org roles. New code: `organisationRoleSchema` (OWNER/ADMIN/MANAGER/OPERATIONS/VIEWER). */
export const legacyOrganisationRoleSchema = z.enum(['OWNER', 'ADMIN', 'RESEARCHER', 'ANALYST', 'VIEWER']);
/** @deprecated */
export type LegacyOrganisationRole = z.infer<typeof legacyOrganisationRoleSchema>;

/** @deprecated */
export const legacyOrganisationTypeSchema = z.enum(['STARTUP', 'D2C_BRAND', 'AGENCY', 'ENTERPRISE', 'INDIVIDUAL']);

/** @deprecated Research workspace DTO. New code: `organisationSchema` (seller organisation). */
export const legacyOrganisationSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  organisationType: legacyOrganisationTypeSchema,
  verificationStatus: z.string(),
  createdAt: z.string().datetime(),
});
/** @deprecated */
export type LegacyOrganisationDto = z.infer<typeof legacyOrganisationSchema>;

/** @deprecated */
export const legacyProjectStageSchema = z.enum(['IDEA', 'PROTOTYPE', 'MVP', 'LAUNCHED', 'GROWTH']);
/** @deprecated */
export const legacyProjectStatusSchema = z.enum(['ACTIVE', 'ARCHIVED']);

/** @deprecated */
export const legacyCreateProjectSchema = z.object({
  name: z.string().min(2).max(140),
  categoryId: z.string().uuid().optional(),
  stage: legacyProjectStageSchema.default('IDEA'),
  targetCustomer: z.string().min(2).max(300).optional(),
  problemStatement: z.string().min(2).max(1000).optional(),
  hypothesis: z.string().min(2).max(1000).optional(),
});
/** @deprecated */
export type LegacyCreateProjectInput = z.infer<typeof legacyCreateProjectSchema>;

/** @deprecated */
export const legacyProjectSchema = z.object({
  id: z.string().uuid(),
  organisationId: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  categoryId: z.string().uuid().nullable(),
  stage: legacyProjectStageSchema,
  status: legacyProjectStatusSchema,
  targetCustomer: z.string().nullable(),
  problemStatement: z.string().nullable(),
  hypothesis: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
/** @deprecated */
export type LegacyProjectDto = z.infer<typeof legacyProjectSchema>;

/** @deprecated */
export const legacyCampaignStatusSchema = z.enum([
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
/** @deprecated */
export type LegacyCampaignStatus = z.infer<typeof legacyCampaignStatusSchema>;

/** @deprecated */
export const legacyCreateCampaignSchema = z.object({
  name: z.string().min(2).max(160),
  objective: z.enum([
    'PROBLEM_DISCOVERY',
    'CONCEPT_TEST',
    'PACKAGING_TEST',
    'FEATURE_PRIORITISATION',
    'PRICE_ACCEPTANCE',
    'MESSAGE_TEST',
  ]),
  researchMethod: z.enum(['SURVEY']).default('SURVEY'),
  recruitmentSource: z.enum(['BYOA', 'HUNCHLABS_PANEL', 'PARTNER_PANEL', 'MIXED']).default('BYOA'),
  targetCompletes: z.number().int().min(1).max(10000),
  startsAt: z.string().datetime().optional(),
  endsAt: z.string().datetime().optional(),
});
/** @deprecated */
export type LegacyCreateCampaignInput = z.infer<typeof legacyCreateCampaignSchema>;

/** @deprecated */
export const legacyAudienceDefinitionV1Schema = z.object({
  schemaVersion: z.literal(1),
  match: z.enum(['all', 'any']).default('all'),
  rules: z
    .array(
      z.object({
        field: z.enum(['ageBand', 'stateCode', 'cityId', 'language', 'interest', 'segmentKey']),
        operator: z.enum(['eq', 'in', 'not_in']),
        value: z.union([z.string().min(1), z.array(z.string().min(1)).min(1).max(50)]),
      }),
    )
    .max(20)
    .default([]),
  quotas: z
    .array(
      z.object({
        field: z.enum(['ageBand', 'stateCode', 'cityId', 'language', 'interest', 'segmentKey']),
        buckets: z.array(z.object({ value: z.string().min(1), target: z.number().int().min(1).max(10000) })).min(1),
      }),
    )
    .max(5)
    .default([]),
});
/** @deprecated */
export type LegacyAudienceDefinitionV1 = z.infer<typeof legacyAudienceDefinitionV1Schema>;

/** @deprecated */
export const legacyParticipationStatusSchema = z.enum([
  'INVITED',
  'OPENED',
  'SCREENING',
  'ELIGIBLE',
  'IN_PROGRESS',
  'SUBMITTED',
  'ACCEPTED',
  'REJECTED',
  'FLAGGED',
  'EXPIRED',
]);
/** @deprecated */
export type LegacyParticipationStatus = z.infer<typeof legacyParticipationStatusSchema>;

/** @deprecated */
export const legacyIncentiveStatusSchema = z.enum(['PENDING', 'APPROVED', 'PROCESSING', 'PAID', 'FAILED', 'REVERSED']);
/** @deprecated */
export type LegacyIncentiveStatus = z.infer<typeof legacyIncentiveStatusSchema>;

/** @deprecated */
export const legacyReportStatusSchema = z.enum(['QUEUED', 'GENERATING', 'READY', 'FAILED', 'SUPERSEDED']);
/** @deprecated */
export type LegacyReportStatus = z.infer<typeof legacyReportStatusSchema>;

import { z } from 'zod';
import {
  moderationDecisionValueSchema,
  moderationStatusSchema,
  organisationStatusSchema,
  sellerTierSchema,
  sellerVerificationStatusSchema,
} from '../common/commerce-enums.js';
import { isoDateTimeSchema, uuidSchema } from '../common/primitives.js';
import { moderationCaseSchema } from './index.js';

/**
 * Admin moderation API (catalog agent, Plan 02 §4.5, §11.6):
 * - `GET  /v1/admin/queues/seller-kyb|products|batch-terms|media` → `adminQueueItemSchema[]` (paginated)
 * - `GET  /v1/admin/moderation/cases/:caseId` → {@link moderationCaseDetailSchema}
 * - `POST /v1/admin/moderation/cases/:caseId/assign` (`assignModerationCaseSchema`) → `moderationCaseSchema`
 * - `POST /v1/admin/moderation/cases/:caseId/decision` (`moderationDecisionSchema`) → `moderationCaseSchema`
 * - `GET  /v1/admin/assets/:assetId/url` → `signedAssetUrlSchema` (private files, audited)
 */

export const moderationCaseOrganisationSchema = z.object({
  id: uuidSchema,
  slug: z.string(),
  displayName: z.string(),
  status: organisationStatusSchema,
  verificationStatus: sellerVerificationStatusSchema,
  tier: sellerTierSchema,
});
export type ModerationCaseOrganisationDto = z.infer<typeof moderationCaseOrganisationSchema>;

export const moderationCaseHistoryEntrySchema = z.object({
  id: uuidSchema,
  status: moderationStatusSchema,
  decision: moderationDecisionValueSchema.nullable(),
  sellerVisibleNotes: z.string().nullable(),
  decidedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type ModerationCaseHistoryEntryDto = z.infer<typeof moderationCaseHistoryEntrySchema>;

/**
 * `GET /v1/admin/moderation/cases/:caseId`. `subject` is a read-only snapshot for the reviewer,
 * keyed by subject type:
 * - SELLER_KYB: `{ profile, checklist, checks, documents, licences, payoutAccounts, agreements }`
 *   (masked; documents open through `/admin/assets/:assetId/url`)
 * - PRODUCT: `{ product, category }` (`productDetailSchema` with signed media URLs)
 * - BATCH_TERMS: `{ batch, product, preview }` (`batchDetailSchema`, `batchPreviewSchema`)
 * - MEDIA: `{ asset, productMedia }`
 */
export const moderationCaseDetailSchema = moderationCaseSchema.extend({
  subjectVersion: z.number().int().nullable(),
  policyCode: z.string(),
  priority: z.number().int(),
  internalNotesRestricted: z.string().nullable(),
  decidedByUserId: uuidSchema.nullable(),
  closedAt: isoDateTimeSchema.nullable(),
  organisation: moderationCaseOrganisationSchema.nullable(),
  /** What the system recorded when the case was opened (submission checklist, trigger, changed fields). */
  submission: z.record(z.unknown()),
  subject: z.record(z.unknown()),
  /** Earlier cases for the same subject, newest first. */
  history: z.array(moderationCaseHistoryEntrySchema),
});
export type ModerationCaseDetailDto = z.infer<typeof moderationCaseDetailSchema>;

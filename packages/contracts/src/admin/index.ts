import { z } from 'zod';
import { complianceSchemaIdSchema } from '../catalog/compliance/index.js';
import {
  categoryStatusSchema,
  fulfilmentClassSchema,
  moderationDecisionValueSchema,
  moderationStatusSchema,
  moderationSubjectTypeSchema,
  riskSignalCodeSchema,
  sellerTierSchema,
} from '../common/commerce-enums.js';
import { bpsSchema, moneyMinorSchema, nonNegativeMoneyMinorSchema, positiveMoneyMinorSchema } from '../common/money.js';
import { cursorPaginationQuerySchema } from '../common/pagination.js';
import { isoDateTimeSchema, slugSchema, uuidSchema } from '../common/primitives.js';

/** Admin queues (`GET /admin/queues/:queue`, Plan 02 §11.6). */
export const adminQueueSchema = z.enum([
  'seller-kyb',
  'products',
  'batch-terms',
  'media',
  'risk',
  'grievances',
  'refund-failures',
  'payout-approvals',
  'chargebacks',
]);
export type AdminQueue = z.infer<typeof adminQueueSchema>;

/** Query-string boolean: only the literals "true" / "false". */
const queryBooleanSchema = z.enum(['true', 'false']).transform((v) => v === 'true');

export const adminQueueQuerySchema = cursorPaginationQuerySchema.extend({
  assignedToMe: queryBooleanSchema.optional(),
  overdueOnly: queryBooleanSchema.optional(),
});
export type AdminQueueQuery = z.infer<typeof adminQueueQuerySchema>;

export const adminQueueItemSchema = z.object({
  id: uuidSchema,
  queue: adminQueueSchema,
  subjectType: z.string(),
  subjectId: uuidSchema,
  organisationId: uuidSchema.nullable(),
  title: z.string(),
  status: z.string(),
  assignedToUserId: uuidSchema.nullable(),
  slaDueAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type AdminQueueItemDto = z.infer<typeof adminQueueItemSchema>;

// ---------- Moderation — Plan 02 §4.5 ----------

export const moderationChecklistItemSchema = z
  .object({
    code: z.string().regex(/^[A-Z0-9_]{2,64}$/),
    result: z.enum(['PASS', 'FAIL', 'NOT_APPLICABLE']),
    note: z.string().trim().max(500).optional(),
  })
  .strict();
export type ModerationChecklistItem = z.infer<typeof moderationChecklistItemSchema>;

/**
 * `POST /admin/moderation/cases/:caseId/decision` (`admin.moderation:decide`).
 * Extends the research-era decision: `founderVisibleNotes` → `sellerVisibleNotes`,
 * plus the reviewer checklist. Changes/rejections must say why.
 */
export const moderationDecisionSchema = z
  .object({
    decision: moderationDecisionValueSchema,
    sellerVisibleNotes: z.string().trim().max(2_000).optional(),
    internalNotesRestricted: z.string().trim().max(2_000).optional(),
    checklist: z.array(moderationChecklistItemSchema).max(50).default([]),
    /** Optional reason codes for analytics (e.g. HEALTH_CLAIM, MISSING_LABEL). */
    reasonCodes: z.array(z.string().regex(/^[A-Z0-9_]{2,64}$/)).max(10).optional(),
  })
  .strict()
  .refine((v) => v.decision === 'APPROVE' || (v.sellerVisibleNotes ?? '').length > 0, {
    message: 'Explain the decision to the seller',
    path: ['sellerVisibleNotes'],
  });
export type ModerationDecisionInput = z.infer<typeof moderationDecisionSchema>;

export const assignModerationCaseSchema = z.object({ assigneeUserId: uuidSchema.nullable() }).strict();
export type AssignModerationCaseInput = z.infer<typeof assignModerationCaseSchema>;

export const moderationCaseSchema = z.object({
  id: uuidSchema,
  subjectType: moderationSubjectTypeSchema,
  subjectId: uuidSchema,
  organisationId: uuidSchema.nullable(),
  status: moderationStatusSchema,
  assignedToUserId: uuidSchema.nullable(),
  decision: moderationDecisionValueSchema.nullable(),
  sellerVisibleNotes: z.string().nullable(),
  checklist: z.array(moderationChecklistItemSchema),
  slaDueAt: isoDateTimeSchema.nullable(),
  decidedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type ModerationCaseDto = z.infer<typeof moderationCaseSchema>;

// ---------- Seller interventions — admin.seller:manage ----------

export const suspendOrganisationSchema = z
  .object({
    reason: z.string().trim().min(10).max(1_000),
    /** Pause LIVE batches as well (default true). */
    pauseLiveBatches: z.boolean().default(true),
  })
  .strict();
export type SuspendOrganisationInput = z.infer<typeof suspendOrganisationSchema>;

export const reinstateOrganisationSchema = z.object({ reason: z.string().trim().min(10).max(1_000) }).strict();
export type ReinstateOrganisationInput = z.infer<typeof reinstateOrganisationSchema>;

/** `POST /admin/organisations/:orgId/tier` ⬆. TRUSTED caps are admin-set within the plan ceilings. */
export const setSellerTierSchema = z
  .object({
    tier: sellerTierSchema,
    reason: z.string().trim().min(10).max(1_000),
    maxLiveBatches: z.number().int().min(0).max(20).optional(),
    /** TRUSTED ≤ ₹15,00,000. */
    maxBatchTargetMinor: positiveMoneyMinorSchema.optional(),
    /** TRUSTED ≤ 7000. */
    maxAdvanceBps: bpsSchema.optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.maxBatchTargetMinor !== undefined && v.maxBatchTargetMinor > 150_000_000) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['maxBatchTargetMinor'], message: 'Cap is ₹15,00,000' });
    }
    if (v.maxAdvanceBps !== undefined && v.maxAdvanceBps > 7_000) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['maxAdvanceBps'], message: 'Advance cap is 70 %' });
    }
  });
export type SetSellerTierInput = z.infer<typeof setSellerTierSchema>;

// ---------- Batch / pre-order / risk interventions ----------

/** `POST /admin/batches/:batchId/force-fail` · `/force-cancel` ⬆ 🔑. */
export const adminBatchInterventionSchema = z
  .object({ reason: z.string().trim().min(10).max(1_000), confirm: z.literal(true) })
  .strict();
export type AdminBatchInterventionInput = z.infer<typeof adminBatchInterventionSchema>;

/** `POST /admin/batches/:batchId/risk-hold` ⬆ 🔑: freezes releases (Tranche B/C). */
export const setRiskHoldSchema = z
  .object({ hold: z.boolean(), reason: z.string().trim().min(10).max(1_000) })
  .strict();
export type SetRiskHoldInput = z.infer<typeof setRiskHoldSchema>;

/** `POST /admin/preorders/:id/void` 🔑 (`admin.risk:decide`): fraud void → full refund, excluded from capital. */
export const voidPreorderSchema = z
  .object({
    reason: z.string().trim().min(10).max(1_000),
    riskSignalIds: z.array(uuidSchema).max(20).default([]),
  })
  .strict();
export type VoidPreorderInput = z.infer<typeof voidPreorderSchema>;

export const riskSignalSchema = z.object({
  id: uuidSchema,
  code: riskSignalCodeSchema,
  batchId: uuidSchema.nullable(),
  preorderId: uuidSchema.nullable(),
  organisationId: uuidSchema.nullable(),
  score: z.number().int().min(0).max(100),
  /** Redacted details (hashes and counts, no raw PII). */
  details: z.record(z.unknown()),
  resolvedAt: isoDateTimeSchema.nullable(),
  resolution: z.string().nullable(),
  createdAt: isoDateTimeSchema,
});
export type RiskSignalDto = z.infer<typeof riskSignalSchema>;

export const resolveRiskSignalSchema = z
  .object({
    resolution: z.enum(['DISMISSED', 'PREORDER_VOIDED', 'SELLER_WARNED', 'SELLER_SUSPENDED']),
    note: z.string().trim().max(1_000).optional(),
  })
  .strict();
export type ResolveRiskSignalInput = z.infer<typeof resolveRiskSignalSchema>;

// ---------- Finance — admin.finance:read ----------

export const reconciliationQuerySchema = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD') });
export type ReconciliationQuery = z.infer<typeof reconciliationQuerySchema>;

/** `GET /admin/reconciliation/daily`: I-2 check (provider vs ledger). */
export const dailyReconciliationSchema = z.object({
  date: z.string(),
  providerCapturedMinor: nonNegativeMoneyMinorSchema,
  ledgerCapturedMinor: nonNegativeMoneyMinorSchema,
  providerRefundedMinor: nonNegativeMoneyMinorSchema,
  ledgerRefundedMinor: nonNegativeMoneyMinorSchema,
  providerFeesMinor: nonNegativeMoneyMinorSchema,
  differenceMinor: moneyMinorSchema,
  balanced: z.boolean(),
  mismatches: z.array(
    z.object({ reference: z.string(), kind: z.string(), providerMinor: moneyMinorSchema, ledgerMinor: moneyMinorSchema }),
  ),
  generatedAt: isoDateTimeSchema,
});
export type DailyReconciliationDto = z.infer<typeof dailyReconciliationSchema>;

// ---------- Catalogue admin — admin.catalog:manage ----------

export const upsertCategorySchema = z
  .object({
    slug: slugSchema,
    name: z.string().trim().min(2).max(80),
    parentId: uuidSchema.nullable().optional(),
    status: categoryStatusSchema,
    fulfilmentClass: fulfilmentClassSchema.nullable().optional(),
    preorderEnabled: z.boolean(),
    complianceSchemaId: complianceSchemaIdSchema.nullable().optional(),
    requiredLicenceTypes: z.array(z.string()).max(5).default([]),
  })
  .strict();
export type UpsertCategoryInput = z.infer<typeof upsertCategorySchema>;

export const prohibitedTermSchema = z.object({
  id: uuidSchema,
  term: z.string(),
  matchType: z.enum(['EXACT', 'WORD', 'REGEX']),
  severity: z.enum(['BLOCK', 'FLAG']),
  reason: z.string(),
  createdAt: isoDateTimeSchema,
});
export type ProhibitedTermDto = z.infer<typeof prohibitedTermSchema>;

export const createProhibitedTermSchema = z
  .object({
    term: z.string().trim().min(2).max(120),
    matchType: z.enum(['EXACT', 'WORD', 'REGEX']).default('WORD'),
    severity: z.enum(['BLOCK', 'FLAG']).default('FLAG'),
    reason: z.string().trim().min(3).max(300),
  })
  .strict();
export type CreateProhibitedTermInput = z.infer<typeof createProhibitedTermSchema>;

// ---------- Audit — admin.audit:read ----------

export const auditLogQuerySchema = cursorPaginationQuerySchema.extend({
  actorUserId: uuidSchema.optional(),
  organisationId: uuidSchema.optional(),
  action: z.string().max(80).optional(),
  from: isoDateTimeSchema.optional(),
  to: isoDateTimeSchema.optional(),
});
export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;

export const auditLogEntrySchema = z.object({
  id: uuidSchema,
  actorUserId: uuidSchema.nullable(),
  organisationId: uuidSchema.nullable(),
  action: z.string(),
  subjectType: z.string(),
  subjectId: z.string().nullable(),
  /** Redacted diff/metadata. */
  metadata: z.record(z.unknown()),
  createdAt: isoDateTimeSchema,
});
export type AuditLogEntryDto = z.infer<typeof auditLogEntrySchema>;

/** `POST /admin/reconciliation/discrepancies/:discrepancyId/resolve`: close an OPEN discrepancy with an audited note. */
export const resolveReconciliationDiscrepancySchema = z
  .object({ status: z.enum(['RESOLVED', 'IGNORED']), note: z.string().trim().min(5).max(500) })
  .strict();
export type ResolveReconciliationDiscrepancyInput = z.infer<typeof resolveReconciliationDiscrepancySchema>;

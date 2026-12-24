import { z } from 'zod';
import { refundPolicyCodeSchema, returnPolicyCodeSchema } from '../catalog/compliance/index.js';
import { attributionChannelSchema } from '../common/attribution.js';
import {
  amendmentOutcomeSchema,
  amendmentTypeSchema,
  batchPaymentModeSchema,
  batchStatusSchema,
  sellerTierSchema,
  termsVersionStatusSchema,
} from '../common/commerce-enums.js';
import { indianStateCodeSchema, pincodeSchema } from '../common/india.js';
import { bpsSchema, nonNegativeMoneyMinorSchema, positiveMoneyMinorSchema } from '../common/money.js';
import { cursorPaginationQuerySchema } from '../common/pagination.js';
import { isoDateTimeSchema, uuidSchema } from '../common/primitives.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

/** Batch parameter limits (Plan 02 §5.1–5.2, §5.6; joint with Plan 03 D10). Caps per tier live in config. */
export const BATCH_LIMITS = {
  minTiers: 1,
  maxTiers: 5,
  minZones: 1,
  maxZones: 20,
  minLiveWindowDays: 7,
  maxLiveWindowDays: 30,
  maxProductionStartAfterCutoffDays: 7,
  maxDispatchAfterCutoffDays: 45,
  dispatchDeadlineGraceDays: 7,
  maxUnitsMultipleOfMoq: 3,
  maxCutoffExtensionDays: 14,
  cutoffExtensionMinNoticeHours: 48,
  softDelayThresholdDays: 21,
  amendmentResponseWindowDays: 7,
  plannedHoldingDays: 90,
  hardHoldingCeilingDays: 120,
  earlyCloseNoticeHours: 24,
  paymentGraceMinutes: 30,
  reservationMinutes: 15,
  /** Target ≥ the minimum tier price × 10 (sanity, §5.2). */
  minTargetToMinTierPriceMultiple: 10,
  /** Pre-order size limit when `advanceBps > 0` (§6.4 rule 4): ₹10,000. */
  maxPreorderTotalWithAdvanceMinor: 1_000_000,
  /** Buyer Protection cap per pre-order (D-5): ₹5,000. */
  defaultBuyerProtectionCapMinor: 500_000,
  defaultHoldbackBps: 1_000,
} as const;

/** Progress is hidden until ≥ 10 % of target or ≥ 10 confirmed buyers (Plan 03 D11), then never hidden again. */
export const PROGRESS_PUBLIC_THRESHOLD = { minPctBps: 1_000, minBuyers: 10 } as const;

/** True when the instant is exactly 23:59:59 in IST (cutoffs are fixed to the end of an IST day, §5.1). */
export function isIstEndOfDay(iso: string): boolean {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return false;
  const ist = new Date(ms + IST_OFFSET_MS);
  return ist.getUTCHours() === 23 && ist.getUTCMinutes() === 59 && ist.getUTCSeconds() === 59;
}

// ============================================================================
// Release policy — Plan 02 §6.4 (in the immutable terms; Σ bps = 10000)
// ============================================================================

export const releasePolicySchema = z
  .object({
    /** Tranche A at FUNDED, only against a verified supplier PO; NEW ≤ 3000, ESTABLISHED ≤ 5000, TRUSTED ≤ 7000. */
    advanceBps: bpsSchema,
    /** Tranche B at first handover. */
    dispatchBps: bpsSchema,
    /** Tranche C after delivery + return window. */
    holdbackBps: bpsSchema,
    advanceRequiresPo: z.boolean(),
    buyerProtectionCapMinor: nonNegativeMoneyMinorSchema,
    /** Required (≤ ₹10,000) when `advanceBps > 0`. */
    maxPreorderTotalMinor: positiveMoneyMinorSchema.nullable(),
  })
  .strict()
  .superRefine((p, ctx) => {
    if (p.advanceBps + p.dispatchBps + p.holdbackBps !== 10_000) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'advanceBps + dispatchBps + holdbackBps must equal 10000' });
    }
    if (p.advanceBps > 0) {
      if (!p.advanceRequiresPo) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['advanceRequiresPo'], message: 'An advance always requires a verified PO' });
      }
      if (p.maxPreorderTotalMinor === null || p.maxPreorderTotalMinor > BATCH_LIMITS.maxPreorderTotalWithAdvanceMinor) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['maxPreorderTotalMinor'],
          message: 'Advance-taking batches cap each pre-order at ₹10,000',
        });
      }
    }
  });
export type ReleasePolicy = z.infer<typeof releasePolicySchema>;

/** Maximum Tranche A per seller tier (bps). TRUSTED is admin-set up to this ceiling. */
export const MAX_ADVANCE_BPS_BY_TIER: Readonly<Record<z.infer<typeof sellerTierSchema>, number>> = {
  NEW: 3_000,
  ESTABLISHED: 5_000,
  TRUSTED: 7_000,
};

// ============================================================================
// Tiers and delivery zones — Plan 02 §5.1, §7.3
// ============================================================================

export const tierCodeSchema = z.string().regex(/^[A-Z0-9][A-Z0-9_-]{0,23}$/, 'Upper-case code, e.g. PACK_10');

export const batchTierInputSchema = z
  .object({
    code: tierCodeSchema,
    label: z.string().trim().min(2).max(60),
    variantId: uuidSchema,
    /** Base units consumed per item (e.g. 10 for a 10-pack). */
    unitsPerItem: z.number().int().min(1).max(1_000),
    /** GST-inclusive selling price per item; ≤ the variant's MRP (checked server-side). */
    priceMinor: positiveMoneyMinorSchema,
    maxQtyPerBuyer: z.number().int().min(1).max(1_000),
    /** Optional tier-level cap on items sold. */
    maxItems: z.number().int().positive().optional(),
  })
  .strict();
export type BatchTierInput = z.infer<typeof batchTierInputSchema>;

function uniqueBy<T>(items: readonly T[], key: (item: T) => string): boolean {
  return new Set(items.map(key)).size === items.length;
}

/** `PUT /batches/:batchId/tiers`: replaces the whole set on the DRAFT terms version (1–5 tiers). */
export const replaceBatchTiersSchema = z
  .object({
    tiers: z
      .array(batchTierInputSchema)
      .min(BATCH_LIMITS.minTiers)
      .max(BATCH_LIMITS.maxTiers)
      .refine((tiers) => uniqueBy(tiers, (t) => t.code), 'Tier codes must be unique'),
  })
  .strict();
export type ReplaceBatchTiersInput = z.infer<typeof replaceBatchTiersSchema>;

export const batchTierSchema = z.object({
  id: uuidSchema,
  code: z.string(),
  label: z.string(),
  variantId: uuidSchema,
  variantName: z.string(),
  unitsPerItem: z.number().int().positive(),
  priceMinor: nonNegativeMoneyMinorSchema,
  mrpMinor: nonNegativeMoneyMinorSchema,
  maxQtyPerBuyer: z.number().int().positive(),
  maxItems: z.number().int().positive().nullable(),
});
export type BatchTierDto = z.infer<typeof batchTierSchema>;

/** Zone rule (`BatchDeliveryZone.rule`): one of a state list, PIN prefixes (3–5 digits) or exact PINs. */
export const zoneRuleSchema = z.union([
  z.object({ states: z.array(indianStateCodeSchema).min(1).max(36) }).strict(),
  z
    .object({
      pincodePrefixes: z
        .array(z.string().regex(/^[1-9][0-9]{2,4}$/, '3–5 digit PIN prefix'))
        .min(1)
        .max(500),
    })
    .strict(),
  z.object({ pincodes: z.array(pincodeSchema).min(1).max(5_000) }).strict(),
]);
export type ZoneRule = z.infer<typeof zoneRuleSchema>;

export const zoneCodeSchema = z.string().regex(/^[A-Z0-9][A-Z0-9_-]{0,23}$/, 'Upper-case code, e.g. KA or METRO_SOUTH');

export const batchDeliveryZoneInputSchema = z
  .object({
    code: zoneCodeSchema,
    label: z.string().trim().min(2).max(60),
    rule: zoneRuleSchema,
    /** Per pre-order, GST-inclusive; 0 = free. */
    deliveryFeeMinor: nonNegativeMoneyMinorSchema,
    estDeliveryDaysMin: z.number().int().min(1).max(30).optional(),
    estDeliveryDaysMax: z.number().int().min(1).max(30).optional(),
  })
  .strict()
  .refine(
    (z_) =>
      z_.estDeliveryDaysMin === undefined ||
      z_.estDeliveryDaysMax === undefined ||
      z_.estDeliveryDaysMin <= z_.estDeliveryDaysMax,
    { message: 'estDeliveryDaysMin must be ≤ estDeliveryDaysMax', path: ['estDeliveryDaysMax'] },
  );
export type BatchDeliveryZoneInput = z.infer<typeof batchDeliveryZoneInputSchema>;

/** `PUT /batches/:batchId/zones`. Zones are matched in order; first match wins. GST-mode rules (I-11) are server-side. */
export const replaceBatchZonesSchema = z
  .object({
    zones: z
      .array(batchDeliveryZoneInputSchema)
      .min(BATCH_LIMITS.minZones)
      .max(BATCH_LIMITS.maxZones)
      .refine((zones) => uniqueBy(zones, (z_) => z_.code), 'Zone codes must be unique'),
  })
  .strict();
export type ReplaceBatchZonesInput = z.infer<typeof replaceBatchZonesSchema>;

export const batchDeliveryZoneSchema = z.object({
  id: uuidSchema,
  code: z.string(),
  label: z.string(),
  rule: zoneRuleSchema,
  deliveryFeeMinor: nonNegativeMoneyMinorSchema,
  estDeliveryDaysMin: z.number().int().nullable(),
  estDeliveryDaysMax: z.number().int().nullable(),
});
export type BatchDeliveryZoneDto = z.infer<typeof batchDeliveryZoneSchema>;

// ============================================================================
// Terms — Plan 02 §5.1, §5.3
// ============================================================================

const termsFieldsSchema = z.object({
  /** GST-inclusive goods value needed; excludes delivery fees. Funding test is on capital (§5.1). */
  targetCapitalMinor: positiveMoneyMinorSchema,
  moqUnits: z.number().int().positive(),
  maxUnits: z.number().int().positive(),
  maxUnitsPerBuyer: z.number().int().positive(),
  opensAt: isoDateTimeSchema,
  /** Must be 23:59:59 IST of a date. */
  cutoffAt: isoDateTimeSchema.refine(isIstEndOfDay, 'Cutoff must be 23:59:59 IST'),
  estProductionStartAt: isoDateTimeSchema,
  estDispatchFrom: isoDateTimeSchema,
  estDispatchBy: isoDateTimeSchema,
  refundPolicyCode: refundPolicyCodeSchema,
  returnPolicyCode: returnPolicyCodeSchema,
  releasePolicy: releasePolicySchema,
  /** Short FAQ shown on the batch page; non-material (minor version edits allowed while LIVE). */
  faq: z
    .array(z.object({ q: z.string().trim().min(3).max(200), a: z.string().trim().min(1).max(2_000) }).strict())
    .max(20),
});

type TermsFields = z.infer<typeof termsFieldsSchema>;

/** Cross-field schedule and capacity rules (§5.1); applied to whichever fields are present. */
export function checkBatchTerms(
  v: { [K in keyof TermsFields]?: TermsFields[K] | undefined },
  ctx: z.RefinementCtx,
): void {
  const t = (iso: string | undefined): number | undefined => (iso === undefined ? undefined : Date.parse(iso));
  const opens = t(v.opensAt);
  const cutoff = t(v.cutoffAt);
  const prodStart = t(v.estProductionStartAt);
  const dispatchFrom = t(v.estDispatchFrom);
  const dispatchBy = t(v.estDispatchBy);
  const issue = (path: string, message: string): void => {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
  };

  if (v.moqUnits !== undefined && v.maxUnits !== undefined) {
    if (v.maxUnits < v.moqUnits) issue('maxUnits', 'maxUnits must be ≥ moqUnits');
    if (v.maxUnits > v.moqUnits * BATCH_LIMITS.maxUnitsMultipleOfMoq) issue('maxUnits', 'maxUnits must be ≤ 3 × moqUnits');
  }
  if (v.maxUnits !== undefined && v.maxUnitsPerBuyer !== undefined && v.maxUnitsPerBuyer > v.maxUnits) {
    issue('maxUnitsPerBuyer', 'maxUnitsPerBuyer must be ≤ maxUnits');
  }
  if (opens !== undefined && cutoff !== undefined) {
    const days = (cutoff - opens) / DAY_MS;
    if (days < BATCH_LIMITS.minLiveWindowDays || days > BATCH_LIMITS.maxLiveWindowDays) {
      issue('cutoffAt', 'The live window must be 7–30 days');
    }
  }
  if (cutoff !== undefined && prodStart !== undefined) {
    if (prodStart < cutoff || prodStart - cutoff > BATCH_LIMITS.maxProductionStartAfterCutoffDays * DAY_MS) {
      issue('estProductionStartAt', 'Production must start within 7 days after cutoff');
    }
  }
  if (dispatchFrom !== undefined && dispatchBy !== undefined && dispatchFrom > dispatchBy) {
    issue('estDispatchFrom', 'estDispatchFrom must be ≤ estDispatchBy');
  }
  if (prodStart !== undefined && dispatchFrom !== undefined && dispatchFrom < prodStart) {
    issue('estDispatchFrom', 'Dispatch cannot start before production');
  }
  if (cutoff !== undefined && dispatchBy !== undefined) {
    if (dispatchBy - cutoff > BATCH_LIMITS.maxDispatchAfterCutoffDays * DAY_MS) {
      issue('estDispatchBy', 'estDispatchBy must be ≤ cutoff + 45 days');
    }
  }
}

/** `PATCH /batches/:batchId/terms`: edits the DRAFT terms version only. */
export const updateBatchTermsSchema = termsFieldsSchema.partial().strict().superRefine(checkBatchTerms);
export type UpdateBatchTermsInput = z.infer<typeof updateBatchTermsSchema>;

/** `POST /products/:productId/batches` (`batch:write`): DRAFT batch + DRAFT terms version. */
export const createBatchSchema = z
  .object({
    paymentMode: batchPaymentModeSchema.default('HELD_UPFRONT'),
    terms: termsFieldsSchema.partial().strict().superRefine(checkBatchTerms).optional(),
  })
  .strict();
export type CreateBatchInput = z.infer<typeof createBatchSchema>;

export const batchTermsVersionSchema = z.object({
  id: uuidSchema,
  batchId: uuidSchema,
  major: z.number().int().positive(),
  minor: z.number().int().nonnegative(),
  /** "v1.0". */
  label: z.string(),
  status: termsVersionStatusSchema,
  targetCapitalMinor: nonNegativeMoneyMinorSchema,
  moqUnits: z.number().int(),
  maxUnits: z.number().int(),
  maxUnitsPerBuyer: z.number().int(),
  opensAt: isoDateTimeSchema,
  cutoffAt: isoDateTimeSchema,
  estProductionStartAt: isoDateTimeSchema,
  estDispatchFrom: isoDateTimeSchema,
  estDispatchBy: isoDateTimeSchema,
  /** `estDispatchBy` + 7 days; after it the buyer is refunded. */
  dispatchDeadlineAt: isoDateTimeSchema,
  refundPolicyCode: refundPolicyCodeSchema,
  returnPolicyCode: returnPolicyCodeSchema,
  returnWindowDays: z.number().int().nonnegative(),
  releasePolicy: releasePolicySchema,
  commissionBps: bpsSchema,
  buyerTermsDocVersion: z.string(),
  tiers: z.array(batchTierSchema),
  zones: z.array(batchDeliveryZoneSchema),
  /** sha256 over RFC 8785 canonical JSON of the snapshot; null while DRAFT. */
  checksumSha256: z.string().regex(/^[a-f0-9]{64}$/).nullable(),
  publishedAt: isoDateTimeSchema.nullable(),
});
export type BatchTermsVersionDto = z.infer<typeof batchTermsVersionSchema>;

// ============================================================================
// Batch (seller view) — Plan 02 §9.2, §11.3
// ============================================================================

export const publicCodeSchema = z.string().regex(/^[A-Za-z0-9]{8}$/, '8-character share code');

export const batchCountersSchema = z.object({
  reservedUnits: z.number().int().nonnegative(),
  committedUnits: z.number().int().nonnegative(),
  committedCapitalMinor: nonNegativeMoneyMinorSchema,
  confirmedPreorderCount: z.number().int().nonnegative(),
  /** RESERVE_THEN_PAY only; shown as "reserved, not paid". */
  reservedCapitalMinor: nonNegativeMoneyMinorSchema,
});
export type BatchCounters = z.infer<typeof batchCountersSchema>;

export const batchSchema = z.object({
  id: uuidSchema,
  organisationId: uuidSchema,
  productId: uuidSchema,
  number: z.number().int().positive(),
  publicCode: publicCodeSchema,
  status: batchStatusSchema,
  paymentMode: batchPaymentModeSchema,
  currentTermsVersionId: uuidSchema.nullable(),
  counters: batchCountersSchema,
  riskHold: z.boolean(),
  thresholdReachedAt: isoDateTimeSchema.nullable(),
  closeAt: isoDateTimeSchema.nullable(),
  closedAt: isoDateTimeSchema.nullable(),
  fundedAt: isoDateTimeSchema.nullable(),
  failedAt: isoDateTimeSchema.nullable(),
  productionStartedAt: isoDateTimeSchema.nullable(),
  dispatchStartedAt: isoDateTimeSchema.nullable(),
  dispatchedAt: isoDateTimeSchema.nullable(),
  deliveredAt: isoDateTimeSchema.nullable(),
  settledAt: isoDateTimeSchema.nullable(),
  cancelledAt: isoDateTimeSchema.nullable(),
  cancelReason: z.string().nullable(),
  progressPublicAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type BatchDto = z.infer<typeof batchSchema>;

export const batchDetailSchema = batchSchema.extend({
  terms: batchTermsVersionSchema.nullable(),
  /** DRAFT version being edited, if any (differs from `terms` only after publish). */
  draftTerms: batchTermsVersionSchema.nullable(),
});
export type BatchDetailDto = z.infer<typeof batchDetailSchema>;

export const batchListQuerySchema = cursorPaginationQuerySchema.extend({
  status: batchStatusSchema.optional(),
  productId: uuidSchema.optional(),
});
export type BatchListQuery = z.infer<typeof batchListQuerySchema>;

// ============================================================================
// Preview and net-proceeds calculator — Plan 02 §6.6, §11.3
// ============================================================================

export const netProceedsLineSchema = z.object({
  code: z.enum([
    'GROSS',
    'COMMISSION',
    'GST_ON_COMMISSION',
    'TCS',
    'TDS',
    'GATEWAY_FEE',
    'FEE_CREDIT',
    'NET',
  ]),
  label: z.string(),
  /** Signed: deductions negative. */
  amountMinor: z.number().int(),
});
export type NetProceedsLine = z.infer<typeof netProceedsLineSchema>;

export const releaseTrancheSchema = z.object({
  kind: z.enum(['ADVANCE', 'DISPATCH', 'HOLDBACK']),
  bps: bpsSchema,
  amountMinor: nonNegativeMoneyMinorSchema,
  releasedWhen: z.string(),
});

export const netProceedsSchema = z.object({
  /** Computed at target capital (illustrative). */
  atCapitalMinor: nonNegativeMoneyMinorSchema,
  commissionBps: bpsSchema,
  lines: z.array(netProceedsLineSchema),
  netMinor: z.number().int(),
  tranches: z.array(releaseTrancheSchema),
});
export type NetProceedsDto = z.infer<typeof netProceedsSchema>;

export const batchValidationIssueSchema = z.object({
  code: z.string(),
  path: z.array(z.string()),
  message: z.string(),
});
export type BatchValidationIssue = z.infer<typeof batchValidationIssueSchema>;

/** `GET /batches/:batchId/preview`: canonical buyer-facing render + net proceeds + submit blockers. */
export const batchPreviewSchema = z.object({
  batchId: uuidSchema,
  termsVersionId: uuidSchema,
  /** Same canonical JSON that becomes `BatchTermsVersion.snapshot` on publish. */
  snapshot: z.record(z.unknown()),
  netProceeds: netProceedsSchema,
  submitBlockers: z.array(batchValidationIssueSchema),
  /** `sha256(canonicalJson(snapshot))`; pass it as `confirmChecksumSha256` when publishing. */
  checksumSha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
});
export type BatchPreviewDto = z.infer<typeof batchPreviewSchema>;

// ============================================================================
// Lifecycle actions — Plan 02 §5.4–5.6, §11.3
// ============================================================================

/** `POST /batches/:batchId/submit`: the net-proceeds acknowledgement is recorded in the snapshot (§5.2). */
export const submitBatchSchema = z
  .object({
    acknowledgeNetProceeds: z.literal(true),
    noteToReviewer: z.string().trim().max(1_000).optional(),
  })
  .strict();
export type SubmitBatchInput = z.infer<typeof submitBatchSchema>;

/** `POST /batches/:batchId/publish` 🔑: APPROVED → SCHEDULED/LIVE; freezes terms (checksum). */
export const publishBatchSchema = z
  .object({ termsVersionId: uuidSchema, confirmChecksumSha256: z.string().regex(/^[a-f0-9]{64}$/).optional() })
  .strict();
export type PublishBatchInput = z.infer<typeof publishBatchSchema>;

export const pauseBatchSchema = z.object({ reason: z.string().trim().min(3).max(500) }).strict();
export type PauseBatchInput = z.infer<typeof pauseBatchSchema>;

export const resumeBatchSchema = z.object({}).strict();
export type ResumeBatchInput = z.infer<typeof resumeBatchSchema>;

/** `POST /batches/:batchId/close-early` 🔑: threshold met; `closeAt = now + 24h`, buyers notified. */
export const closeBatchEarlySchema = z.object({ confirm: z.literal(true) }).strict();
export type CloseBatchEarlyInput = z.infer<typeof closeBatchEarlySchema>;

/** `POST /batches/:batchId/amendments` 🔑 (§5.6). `EARLY_CLOSE` goes through `close-early`. */
export const createBatchAmendmentSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('CUTOFF_EXTENSION'),
      newCutoffAt: isoDateTimeSchema.refine(isIstEndOfDay, 'Cutoff must be 23:59:59 IST'),
      reason: z.string().trim().min(10).max(1_000),
    })
    .strict(),
  z
    .object({
      type: z.literal('DISPATCH_DELAY'),
      newEstDispatchBy: isoDateTimeSchema,
      reason: z.string().trim().min(10).max(1_000),
      evidenceAssetIds: z.array(uuidSchema).min(1).max(10),
    })
    .strict(),
]);
export type CreateBatchAmendmentInput = z.infer<typeof createBatchAmendmentSchema>;

export const batchAmendmentSchema = z.object({
  id: uuidSchema,
  batchId: uuidSchema,
  type: amendmentTypeSchema,
  fromValue: z.record(z.unknown()),
  toValue: z.record(z.unknown()),
  reason: z.string(),
  /** Null when buyers need not respond (e.g. early close). */
  buyerResponseDueAt: isoDateTimeSchema.nullable(),
  defaultOutcome: amendmentOutcomeSchema.nullable(),
  /** New major terms version created by the amendment. */
  termsVersionId: uuidSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type BatchAmendmentDto = z.infer<typeof batchAmendmentSchema>;

/** `POST /batches/:batchId/cancel` 🔑⬆ (OWNER). Paid pre-orders → REFUNDING. */
export const cancelBatchSchema = z
  .object({ reason: z.string().trim().min(10).max(1_000), confirm: z.literal(true) })
  .strict();
export type CancelBatchInput = z.infer<typeof cancelBatchSchema>;

/** `POST /batches/:batchId/production-started`: FUNDED → IN_PRODUCTION. */
export const markProductionStartedSchema = z
  .object({
    note: z.string().trim().max(1_000).optional(),
    evidenceAssetIds: z.array(uuidSchema).max(10).optional(),
  })
  .strict();
export type MarkProductionStartedInput = z.infer<typeof markProductionStartedSchema>;

/** `POST /batches/:batchId/updates`: production update shown to buyers. */
export const createBatchUpdateSchema = z
  .object({
    title: z.string().trim().min(3).max(120),
    body: z.string().trim().min(10).max(5_000),
    assetIds: z.array(uuidSchema).max(8).default([]),
  })
  .strict();
export type CreateBatchUpdateInput = z.infer<typeof createBatchUpdateSchema>;

export const batchUpdateSchema = z.object({
  id: uuidSchema,
  batchId: uuidSchema,
  title: z.string(),
  body: z.string(),
  imageUrls: z.array(z.string().url()),
  postedAt: isoDateTimeSchema,
});
export type BatchUpdateDto = z.infer<typeof batchUpdateSchema>;

// ============================================================================
// Progress — Plan 02 §11.3 (seller) and public (Plan 03 D11)
// ============================================================================

/** `GET /batches/:batchId/progress` (seller). Attribution aggregates only, no PII. */
export const batchProgressSchema = z.object({
  batchId: uuidSchema,
  status: batchStatusSchema,
  targetCapitalMinor: nonNegativeMoneyMinorSchema,
  counters: batchCountersSchema,
  /** committed / target in bps; can exceed 10000 (overfunding up to `maxUnits`). */
  pctBps: z.number().int().nonnegative(),
  maxUnits: z.number().int().positive(),
  remainingUnits: z.number().int().nonnegative(),
  byTier: z.array(
    z.object({
      tierId: uuidSchema,
      code: z.string(),
      items: z.number().int().nonnegative(),
      units: z.number().int().nonnegative(),
      capitalMinor: nonNegativeMoneyMinorSchema,
    }),
  ),
  byZone: z.array(
    z.object({
      zoneCode: z.string(),
      preorders: z.number().int().nonnegative(),
      units: z.number().int().nonnegative(),
    }),
  ),
  byChannel: z.array(
    z.object({
      /** `null` = direct / unattributed. */
      channel: attributionChannelSchema.nullable(),
      preorders: z.number().int().nonnegative(),
      capitalMinor: nonNegativeMoneyMinorSchema,
    }),
  ),
  /** Risk-held pre-orders (excluded from committed capital). */
  heldPreorderCount: z.number().int().nonnegative(),
  updatedAt: isoDateTimeSchema,
});
export type BatchProgressDto = z.infer<typeof batchProgressSchema>;

/** Public progress block; the whole block is `null` until the D11 threshold is first crossed. */
export const publicBatchProgressSchema = z.object({
  pctBps: z.number().int().nonnegative(),
  committedCapitalMinor: nonNegativeMoneyMinorSchema,
  buyerCount: z.number().int().nonnegative(),
  remainingUnits: z.number().int().nonnegative(),
  soldOut: z.boolean(),
});
export type PublicBatchProgress = z.infer<typeof publicBatchProgressSchema>;

export const publicTierSchema = batchTierSchema.omit({ variantId: true }).extend({
  soldOut: z.boolean(),
  /** LM 6(11) unit sale price, declared on the MRP (as on the product page), e.g. "₹81.67 per 100 g". */
  unitSalePriceLabel: z.string().nullable(),
});
export type PublicTierDto = z.infer<typeof publicTierSchema>;

export const publicZoneSchema = z.object({
  code: z.string(),
  label: z.string(),
  deliveryFeeMinor: nonNegativeMoneyMinorSchema,
  /** Human summary of the rule ("Karnataka", "PIN codes starting 560"); full PIN lists are not exposed. */
  coverageSummary: z.string(),
});
export type PublicZoneDto = z.infer<typeof publicZoneSchema>;

/** Seller disclosures rendered on every batch page (CP E-Com Rules 5(3), Plan 02 §4.4). */
export const sellerDisclosureSchema = z.object({
  organisationSlug: z.string(),
  displayName: z.string(),
  legalName: z.string(),
  gstin: z.string().nullable(),
  registeredAddress: z.string(),
  supportEmail: z.string(),
  supportPhoneE164: z.string(),
  grievanceOfficerName: z.string(),
  grievanceEmail: z.string(),
  /** The seller's grievance officer (CP E-Com Rules 5(3)), not the owner's personal contact; null if not given. */
  grievanceOfficerDesignation: z.string().nullable(),
  grievancePhoneE164: z.string().nullable(),
  /** FSSAI licence or registration number for food sellers: the latest verified, unexpired one, else null. */
  fssaiLicenceNumber: z.string().nullable(),
  verified: z.boolean(),
  tier: sellerTierSchema,
});
export type SellerDisclosureDto = z.infer<typeof sellerDisclosureSchema>;

/** Public batch DTO (discovery cards, batch page, share-code resolution). No buyer data. */
export const publicBatchSchema = z.object({
  id: uuidSchema,
  publicCode: publicCodeSchema,
  number: z.number().int().positive(),
  status: batchStatusSchema,
  product: z.object({
    id: uuidSchema,
    slug: z.string(),
    title: z.string(),
    brandName: z.string(),
    shortDescription: z.string(),
    categorySlug: z.string(),
    primaryImageUrl: z.string().url().nullable(),
    /** Primary image is a render/prototype. */
    isRender: z.boolean(),
  }),
  seller: sellerDisclosureSchema,
  termsVersionId: uuidSchema,
  termsLabel: z.string(),
  termsChecksumSha256: z.string(),
  targetCapitalMinor: nonNegativeMoneyMinorSchema,
  opensAt: isoDateTimeSchema,
  cutoffAt: isoDateTimeSchema,
  closeAt: isoDateTimeSchema.nullable(),
  estDispatchFrom: isoDateTimeSchema,
  estDispatchBy: isoDateTimeSchema,
  dispatchDeadlineAt: isoDateTimeSchema,
  refundPolicyCode: refundPolicyCodeSchema,
  returnPolicyCode: returnPolicyCodeSchema,
  releasePolicy: releasePolicySchema,
  tiers: z.array(publicTierSchema),
  zones: z.array(publicZoneSchema),
  minPriceMinor: nonNegativeMoneyMinorSchema,
  /** `null` until public (≥ 10 % of target or ≥ 10 buyers); never hidden again after that. */
  progress: publicBatchProgressSchema.nullable(),
  updates: z.array(batchUpdateSchema),
});
export type PublicBatchDto = z.infer<typeof publicBatchSchema>;

/** Discovery card (subset of the public batch). */
export const publicBatchCardSchema = publicBatchSchema.pick({
  id: true,
  publicCode: true,
  number: true,
  status: true,
  product: true,
  targetCapitalMinor: true,
  cutoffAt: true,
  estDispatchBy: true,
  minPriceMinor: true,
  progress: true,
}).extend({ sellerDisplayName: z.string(), sellerSlug: z.string(), sellerVerified: z.boolean() });
export type PublicBatchCardDto = z.infer<typeof publicBatchCardSchema>;

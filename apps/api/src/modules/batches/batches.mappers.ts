import type {
  BatchAmendmentDto,
  BatchCounters,
  BatchDeliveryZoneDto,
  BatchDetailDto,
  BatchDto,
  BatchTermsVersionDto,
  BatchTierDto,
  RefundPolicyCode,
  ReturnPolicyCode,
  ZoneRule,
} from '@hunchlabs/contracts';
import type { Batch, BatchAmendment, BatchDeliveryZone, BatchTermsVersion, BatchTier, ProductVariant } from '@hunchlabs/database';

import { iso, isoOrNull, minorOrNull, minorToNumber } from '../sellers/shared/values';
import type { BatchProgressTotals } from './progress/batch-progress.port';

export type TierWithVariant = BatchTier & { variant: Pick<ProductVariant, 'name' | 'netQuantityValue' | 'netQuantityUnit'> };
export type VersionWithChildren = BatchTermsVersion & { tiers: TierWithVariant[]; zones: BatchDeliveryZone[] };

export const VERSION_INCLUDE = {
  tiers: { orderBy: { sortOrder: 'asc' as const }, include: { variant: { select: { name: true, netQuantityValue: true, netQuantityUnit: true } } } },
  zones: { orderBy: { sortOrder: 'asc' as const } },
};

export interface DraftExtras {
  faq?: Array<{ q: string; a: string }>;
  zoneDays?: Record<string, { min: number | null; max: number | null }>;
  acknowledgedNetProceeds?: boolean;
  noteToReviewer?: string | null;
}

/** Draft-only fields kept in `snapshot.draft` until publish replaces the snapshot. */
export function draftExtras(version: Pick<BatchTermsVersion, 'snapshot' | 'status'>): DraftExtras {
  const snapshot = (version.snapshot ?? {}) as Record<string, unknown>;
  if (version.status === 'DRAFT') return ((snapshot.draft ?? {}) as DraftExtras) ?? {};
  const zones = Array.isArray(snapshot.zones) ? (snapshot.zones as Array<Record<string, unknown>>) : [];
  return {
    faq: Array.isArray(snapshot.faq) ? (snapshot.faq as Array<{ q: string; a: string }>) : [],
    zoneDays: Object.fromEntries(
      zones.map((zone) => [
        String(zone.code),
        { min: typeof zone.estDeliveryDaysMin === 'number' ? zone.estDeliveryDaysMin : null, max: typeof zone.estTransitDays === 'number' ? zone.estTransitDays : null },
      ]),
    ),
    acknowledgedNetProceeds: snapshot.sellerAcknowledgedNetProceedsPreview === true,
  };
}

export function toTierDto(tier: TierWithVariant): BatchTierDto {
  return {
    id: tier.id,
    code: tier.code,
    label: tier.label,
    variantId: tier.variantId,
    variantName: tier.variant.name,
    unitsPerItem: tier.unitsPerItem,
    priceMinor: minorToNumber(tier.priceMinor),
    mrpMinor: minorToNumber(tier.mrpMinor),
    maxQtyPerBuyer: tier.maxQtyPerBuyer,
    maxItems: tier.maxItems,
  };
}

export function toZoneDto(zone: BatchDeliveryZone, extras: DraftExtras): BatchDeliveryZoneDto {
  const days = extras.zoneDays?.[zone.code];
  return {
    id: zone.id,
    code: zone.code,
    label: zone.label,
    rule: zone.rule as ZoneRule,
    deliveryFeeMinor: minorToNumber(zone.deliveryFeeMinor),
    estDeliveryDaysMin: days?.min ?? null,
    estDeliveryDaysMax: days?.max ?? zone.estTransitDays,
  };
}

export function releasePolicyOf(version: BatchTermsVersion) {
  return {
    advanceBps: version.advanceBps,
    dispatchBps: version.dispatchBps,
    holdbackBps: version.holdbackBps,
    advanceRequiresPo: version.advanceRequiresPo,
    buyerProtectionCapMinor: minorToNumber(version.buyerProtectionCapMinor),
    maxPreorderTotalMinor: minorOrNull(version.maxPreorderTotalMinor),
  };
}

export function toTermsVersionDto(version: VersionWithChildren): BatchTermsVersionDto {
  const extras = draftExtras(version);
  return {
    id: version.id,
    batchId: version.batchId,
    major: version.major,
    minor: version.minor,
    label: `v${version.major}.${version.minor}`,
    status: version.status,
    targetCapitalMinor: minorToNumber(version.targetCapitalMinor),
    moqUnits: version.moqUnits,
    maxUnits: version.maxUnits,
    maxUnitsPerBuyer: version.maxUnitsPerBuyer,
    opensAt: iso(version.opensAt),
    cutoffAt: iso(version.cutoffAt),
    estProductionStartAt: iso(version.estProductionStartAt),
    estDispatchFrom: iso(version.estDispatchFrom),
    estDispatchBy: iso(version.estDispatchBy),
    dispatchDeadlineAt: iso(version.dispatchDeadlineAt),
    refundPolicyCode: version.refundPolicyCode as RefundPolicyCode,
    returnPolicyCode: version.returnPolicyCode as ReturnPolicyCode,
    returnWindowDays: version.returnWindowDays,
    releasePolicy: releasePolicyOf(version),
    commissionBps: version.commissionBps,
    buyerTermsDocVersion: version.buyerTermsDocVersion,
    tiers: version.tiers.map(toTierDto),
    zones: version.zones.map((zone) => toZoneDto(zone, extras)),
    checksumSha256: version.checksumSha256,
    publishedAt: isoOrNull(version.publishedAt),
  };
}

export function countersOf(totals: BatchProgressTotals): BatchCounters {
  return {
    reservedUnits: totals.reservedUnits,
    committedUnits: totals.committedUnits,
    committedCapitalMinor: minorToNumber(totals.committedCapitalMinor),
    confirmedPreorderCount: totals.confirmedPreorderCount,
    reservedCapitalMinor: minorToNumber(totals.reservedCapitalMinor),
  };
}

/** Effective close: an early close (`scheduledCloseAt`) or the published cutoff. */
export function closeAtOf(batch: Pick<Batch, 'scheduledCloseAt'>, published: Pick<BatchTermsVersion, 'cutoffAt'> | null): Date | null {
  return batch.scheduledCloseAt ?? published?.cutoffAt ?? null;
}

export function toBatchDto(batch: Batch, totals: BatchProgressTotals, published: Pick<BatchTermsVersion, 'cutoffAt'> | null): BatchDto {
  return {
    id: batch.id,
    organisationId: batch.organisationId,
    productId: batch.productId,
    number: batch.number,
    publicCode: batch.publicCode,
    status: batch.status,
    paymentMode: batch.paymentMode,
    currentTermsVersionId: batch.currentTermsVersionId,
    counters: countersOf(totals),
    riskHold: batch.riskHold,
    thresholdReachedAt: isoOrNull(batch.thresholdReachedAt),
    closeAt: isoOrNull(closeAtOf(batch, published)),
    closedAt: isoOrNull(batch.closedAt),
    fundedAt: isoOrNull(batch.fundedAt),
    failedAt: isoOrNull(batch.failedAt),
    productionStartedAt: isoOrNull(batch.productionStartedAt),
    dispatchStartedAt: isoOrNull(batch.dispatchStartedAt),
    dispatchedAt: isoOrNull(batch.dispatchedAt),
    deliveredAt: isoOrNull(batch.deliveredAt),
    settledAt: isoOrNull(batch.settledAt),
    cancelledAt: isoOrNull(batch.cancelledAt),
    cancelReason: batch.cancelReason,
    progressPublicAt: isoOrNull(batch.progressPublicAt),
    createdAt: iso(batch.createdAt),
    updatedAt: iso(batch.updatedAt),
  };
}

export function toBatchDetailDto(
  batch: Batch,
  totals: BatchProgressTotals,
  published: VersionWithChildren | null,
  draft: VersionWithChildren | null,
): BatchDetailDto {
  return {
    ...toBatchDto(batch, totals, published),
    terms: published ? toTermsVersionDto(published) : null,
    draftTerms: draft ? toTermsVersionDto(draft) : null,
  };
}

export function toAmendmentDto(amendment: BatchAmendment, termsVersionId: string | null): BatchAmendmentDto {
  return {
    id: amendment.id,
    batchId: amendment.batchId,
    type: amendment.type,
    fromValue: (amendment.fromValue ?? {}) as Record<string, unknown>,
    toValue: (amendment.toValue ?? {}) as Record<string, unknown>,
    reason: amendment.reason,
    buyerResponseDueAt: isoOrNull(amendment.buyerResponseDueAt),
    defaultOutcome: amendment.defaultOutcome,
    termsVersionId,
    createdAt: iso(amendment.createdAt),
  };
}

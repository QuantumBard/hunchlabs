import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { TenantContext } from '@hunchlabs/auth';
import type { ApiEnv } from '@hunchlabs/config';
import {
  BATCH_LIMITS,
  type BatchAmendmentDto,
  type BatchDetailDto,
  type BatchProgressDto,
  type CancelBatchInput,
  type CreateBatchAmendmentInput,
  type PauseBatchInput,
  type PublishBatchInput,
  type ZoneRule,
} from '@hunchlabs/contracts';
import type { Batch, BatchAmendment, Prisma } from '@hunchlabs/database';
import {
  assertBatchTransition,
  BATCH_TRANSITIONS,
  type BatchStatus,
  batchPublishBlockers,
  batchTermsViolations,
  fundingProgressBps,
  type GstRegistrationMode,
} from '@hunchlabs/domain';

import { ApiException, notFound } from '../../../common/errors/api.exception';
import { API_ENV } from '../../../config/api-config.module';
import { AuditService } from '../../../infrastructure/platform/audit.service';
import { OutboxService } from '../../../infrastructure/platform/outbox.service';
import { PrismaService, type PrismaTx } from '../../../infrastructure/prisma/prisma.service';
import { SellerPolicyService } from '../../sellers/services/seller-policy.service';
import { conflict, invalidState, issue, unprocessable, type ValidationIssue } from '../../sellers/shared/http';
import { addDays, DAY_MS, HOUR_MS, iso, minorToNumber } from '../../sellers/shared/values';
import { coveredStates, termsChecksum } from '../batch-terms.helpers';
import { closeAtOf, countersOf, toAmendmentDto, VERSION_INCLUDE, type VersionWithChildren } from '../batches.mappers';
import { BatchProgressReaderRegistry } from '../progress/batch-progress.port';
import { BatchesService, LIVE_LIKE_STATUSES, violationIssue } from './batches.service';
import { TermsSnapshotBuilder } from './terms-snapshot';

/** Seller cancellation is self-serve until funding (§5.5); afterwards it goes through support. */
export const SELLER_CANCELLABLE_STATUSES: readonly BatchStatus[] = [
  'DRAFT',
  'IN_REVIEW',
  'CHANGES_REQUESTED',
  'APPROVED',
  'SCHEDULED',
  'LIVE',
  'PAUSED',
  'CLOSING',
];
const PUBLISH_MIN_CUTOFF_NOTICE_HOURS = 24;

export interface CancelActor {
  actorId: string;
  actorType: 'USER' | 'STAFF';
  requestId: string;
  reason: string;
}

@Injectable()
export class BatchLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    private readonly policy: SellerPolicyService,
    private readonly batches: BatchesService,
    private readonly snapshots: TermsSnapshotBuilder,
    private readonly progress: BatchProgressReaderRegistry,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  // ---------------------------------------------------------------------------------------
  // Publish (APPROVED → SCHEDULED / LIVE; freezes the terms)
  // ---------------------------------------------------------------------------------------

  async publish(tenant: TenantContext, batchId: string, input: PublishBatchInput, requestId: string): Promise<BatchDetailDto> {
    await this.batches.assertSellerActive(tenant.organisationId);
    const ctx = await this.batches.context(this.prisma, tenant.organisationId, batchId);
    if (ctx.batch.status !== 'APPROVED') throw invalidState('Only an approved batch can be published.', { status: ctx.batch.status });
    const draft = ctx.draft;
    if (!draft || draft.id !== input.termsVersionId) {
      throw conflict('These are not the approved terms. Reload the batch.', { reason: 'TERMS_VERSION_MISMATCH' }, 'TERMS_VERSION_MISMATCH');
    }
    const now = new Date();
    const issues = (await this.batches.submitIssues(ctx.batch, draft, { now, minCutoffNoticeHours: PUBLISH_MIN_CUTOFF_NOTICE_HOURS })).filter(
      (entry) => entry.code !== 'PRODUCT_NOT_SUBMITTED',
    );
    const goLive = draft.opensAt.getTime() <= now.getTime();
    const to: BatchStatus = goLive ? 'LIVE' : 'SCHEDULED';
    assertBatchTransition('APPROVED', to);

    await this.prisma.$transaction(async (tx) => {
      // Serialises publishes per seller so the live-batch cap cannot be raced.
      await tx.$queryRaw`SELECT id FROM seller_profiles WHERE organisation_id = ${tenant.organisationId}::uuid FOR UPDATE`;
      const [profile, product, linked, liveBatchCount] = await Promise.all([
        tx.sellerProfile.findUniqueOrThrow({ where: { organisationId: tenant.organisationId } }),
        tx.product.findUniqueOrThrow({ where: { id: ctx.batch.productId }, select: { status: true } }),
        tx.providerLinkedAccount.findFirst({ where: { organisationId: tenant.organisationId, status: 'ACTIVATED' }, select: { status: true } }),
        tx.batch.count({ where: { organisationId: tenant.organisationId, status: { in: [...LIVE_LIKE_STATUSES] } } }),
      ]);
      const blockers = batchPublishBlockers({
        batchStatus: 'APPROVED',
        sellerVerificationStatus: profile.verificationStatus,
        linkedAccountStatus: linked?.status ?? null,
        productStatus: product.status,
        termsStatus: 'PUBLISHED',
        paymentMode: ctx.batch.paymentMode,
        sellerRiskHold: profile.riskHold || ctx.batch.riskHold,
        liveBatchCount,
        maxLiveBatches: profile.maxLiveBatches,
      });
      if (blockers.length > 0 || issues.length > 0) throw publishBlocked(blockers, issues, { liveBatchCount, maxLiveBatches: profile.maxLiveBatches });

      const snapshot = await this.snapshots.build(tx, ctx.batch, draft, { acknowledgedNetProceeds: true });
      const checksumSha256 = termsChecksum(snapshot);
      if (input.confirmChecksumSha256 && input.confirmChecksumSha256 !== checksumSha256) {
        throw conflict('The terms changed since your preview. Review them again before publishing.', { reason: 'CHECKSUM_MISMATCH', checksumSha256 }, 'TERMS_VERSION_MISMATCH');
      }
      await tx.batchTermsVersion.update({
        where: { id: draft.id },
        data: { status: 'PUBLISHED', snapshot: snapshot as Prisma.InputJsonValue, checksumSha256, publishedAt: now, publishedById: tenant.userId },
      });
      const claimed = await tx.batch.updateMany({
        where: { id: batchId, status: 'APPROVED' },
        data: { status: to, currentTermsVersionId: draft.id, publishedAt: now, openedAt: goLive ? now : null, maxUnits: draft.maxUnits },
      });
      if (claimed.count !== 1) throw invalidState('The batch changed while publishing. Reload and try again.');
      if (goLive) await this.lockSlug(tx, tenant.organisationId, now);
      await this.outbox.append(tx, {
        eventType: 'batch.published',
        aggregateId: batchId,
        payload: {
          batchId,
          productId: ctx.batch.productId,
          opensAt: iso(draft.opensAt),
          cutoffAt: iso(draft.cutoffAt),
          targetCapitalMinor: minorToNumber(draft.targetCapitalMinor),
          publicCode: ctx.batch.publicCode,
        },
      });
      if (goLive) await this.outbox.append(tx, { eventType: 'batch.opened', aggregateId: batchId, payload: { batchId } });
      await this.audit.record(tx, {
        actorId: tenant.userId,
        organisationId: tenant.organisationId,
        action: 'batch.published',
        resourceType: 'Batch',
        resourceId: batchId,
        requestId,
        metadata: { termsVersionId: draft.id, checksumSha256, status: to },
      });
    });
    return this.batches.detail(tenant.organisationId, batchId);
  }

  /** Worker + lazy path: SCHEDULED → LIVE once `opensAt` has passed. Returns true when opened. */
  async openIfDue(batchId: string, now = new Date()): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const batch = await tx.batch.findUnique({ where: { id: batchId }, include: { currentTerms: { select: { opensAt: true, status: true } } } });
      if (!batch || batch.status !== 'SCHEDULED' || !batch.currentTerms || batch.currentTerms.opensAt > now) return false;
      const updated = await tx.batch.updateMany({ where: { id: batchId, status: 'SCHEDULED' }, data: { status: 'LIVE', openedAt: now } });
      if (updated.count !== 1) return false;
      await this.lockSlug(tx, batch.organisationId, now);
      await this.outbox.append(tx, { eventType: 'batch.opened', aggregateId: batchId, payload: { batchId } });
      return true;
    });
  }

  // ---------------------------------------------------------------------------------------
  // Pause / resume / close early
  // ---------------------------------------------------------------------------------------

  async pause(tenant: TenantContext, batchId: string, input: PauseBatchInput, requestId: string): Promise<BatchDetailDto> {
    await this.batches.assertSellerActive(tenant.organisationId);
    await this.transition(tenant, batchId, ['LIVE'], 'PAUSED', requestId, { reason: input.reason });
    return this.batches.detail(tenant.organisationId, batchId);
  }

  async resume(tenant: TenantContext, batchId: string, requestId: string): Promise<BatchDetailDto> {
    await this.batches.assertSellerActive(tenant.organisationId);
    const ctx = await this.batches.context(this.prisma, tenant.organisationId, batchId);
    if (ctx.batch.riskHold) throw invalidState('HunchLabs placed this batch on hold. Contact support.', { reason: 'RISK_HOLD' });
    const closeAt = closeAtOf(ctx.batch, ctx.published);
    if (closeAt && closeAt.getTime() <= Date.now()) throw conflict('The batch has reached its close time.', { reason: 'CLOSE_TIME_PASSED' }, 'BATCH_CLOSED');
    await this.transition(tenant, batchId, ['PAUSED'], 'LIVE', requestId, {});
    return this.batches.detail(tenant.organisationId, batchId);
  }

  /** §5.4 early close: goal met → `closeAt = now + 24 h` so buyers keep their cancellation right. */
  async closeEarly(tenant: TenantContext, batchId: string, requestId: string): Promise<BatchDetailDto> {
    await this.batches.assertSellerActive(tenant.organisationId);
    const ctx = await this.batches.context(this.prisma, tenant.organisationId, batchId);
    const published = this.requirePublished(ctx.published);
    if (ctx.batch.status !== 'LIVE') throw invalidState('Only a live batch can be closed early.', { status: ctx.batch.status });
    if (ctx.batch.closeRequestedAt) throw conflict('An early close is already scheduled.', { reason: 'ALREADY_SCHEDULED', closeAt: iso(ctx.batch.scheduledCloseAt ?? published.cutoffAt) });
    const totals = (await this.progress.readTotals([batchId])).get(batchId);
    if (!totals || totals.committedCapitalMinor < published.targetCapitalMinor) {
      throw invalidState('You can close early only after the batch goal is reached.', { reason: 'THRESHOLD_NOT_MET' });
    }
    const now = new Date();
    const closeAt = new Date(now.getTime() + BATCH_LIMITS.earlyCloseNoticeHours * HOUR_MS);
    if (closeAt >= published.cutoffAt) throw invalidState('The cutoff is less than 24 hours away; the batch will close then.', { reason: 'CUTOFF_SOONER' });

    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.batch.updateMany({
        where: { id: batchId, status: 'LIVE', closeRequestedAt: null },
        data: { closeRequestedAt: now, scheduledCloseAt: closeAt, thresholdReachedAt: ctx.batch.thresholdReachedAt ?? now },
      });
      if (updated.count !== 1) throw invalidState('The batch changed. Reload and try again.');
      await tx.batchAmendment.create({
        data: {
          batchId,
          organisationId: tenant.organisationId,
          type: 'EARLY_CLOSE',
          fromValue: { closeAt: iso(published.cutoffAt) },
          toValue: { closeAt: iso(closeAt) },
          reason: 'Batch goal reached; closing early with 24 hours notice.',
          appliedAt: now,
          createdById: tenant.userId,
        },
      });
      await this.outbox.append(tx, { eventType: 'batch.close_scheduled', aggregateId: batchId, payload: { batchId, closeAt: iso(closeAt) } });
      await this.audit.record(tx, {
        actorId: tenant.userId,
        organisationId: tenant.organisationId,
        action: 'batch.close_scheduled',
        resourceType: 'Batch',
        resourceId: batchId,
        requestId,
        metadata: { closeAt: iso(closeAt) },
      });
    });
    return this.batches.detail(tenant.organisationId, batchId);
  }

  // ---------------------------------------------------------------------------------------
  // Amendments (§5.6)
  // ---------------------------------------------------------------------------------------

  async listAmendments(organisationId: string, batchId: string): Promise<BatchAmendmentDto[]> {
    await this.batches.context(this.prisma, organisationId, batchId);
    const rows = await this.prisma.batchAmendment.findMany({ where: { batchId }, orderBy: { createdAt: 'desc' } });
    return rows.map((row) => toAmendmentDto(row, amendmentTermsVersionId(row)));
  }

  async createAmendment(tenant: TenantContext, batchId: string, input: CreateBatchAmendmentInput, requestId: string): Promise<BatchAmendmentDto> {
    await this.batches.assertSellerActive(tenant.organisationId);
    const ctx = await this.batches.context(this.prisma, tenant.organisationId, batchId);
    const published = this.requirePublished(ctx.published);
    const previous = await this.prisma.batchAmendment.findMany({ where: { batchId, type: input.type }, select: { id: true, appliedAt: true } });
    const now = new Date();
    const limits = this.policy.batchLimits();

    if (input.type === 'CUTOFF_EXTENSION') {
      if (ctx.batch.status !== 'LIVE') throw invalidState('The cutoff can only be extended while the batch is live.', { status: ctx.batch.status });
      if (previous.length > 0) throw invalidState('The cutoff can be extended only once.', { reason: 'EXTENSION_ALREADY_USED' });
      if (ctx.batch.closeRequestedAt) throw invalidState('An early close is scheduled; the cutoff cannot be extended.', { reason: 'EARLY_CLOSE_SCHEDULED' });
      if (now.getTime() > published.cutoffAt.getTime() - BATCH_LIMITS.cutoffExtensionMinNoticeHours * HOUR_MS) {
        throw invalidState('Extend the cutoff at least 48 hours before it passes.', { reason: 'EXTENSION_TOO_LATE' });
      }
      const totals = (await this.progress.readTotals([batchId])).get(batchId);
      if (totals && totals.committedCapitalMinor >= published.targetCapitalMinor) {
        throw invalidState('The batch goal is already reached; there is no need to extend.', { reason: 'THRESHOLD_MET' });
      }
      const newCutoffAt = new Date(input.newCutoffAt);
      const shiftMs = newCutoffAt.getTime() - published.cutoffAt.getTime();
      if (shiftMs <= 0) throw unprocessable('The new cutoff must be after the current one.', { issues: [issue('CUTOFF_NOT_LATER', 'newCutoffAt', 'Pick a later date')] });
      if (shiftMs > limits.maxCutoffExtensionDays * DAY_MS) {
        throw unprocessable('The cutoff can move by at most 14 days.', { issues: [issue('EXTENSION_TOO_LONG', 'newCutoffAt', 'At most 14 days')] });
      }
      return this.amendWithNewVersion(tenant, ctx.batch, published, {
        type: 'CUTOFF_EXTENSION',
        reason: input.reason,
        shiftMs,
        shiftCutoff: true,
        evidenceAssetIds: [],
        buyerResponseDueAt: newCutoffAt,
        defaultOutcome: 'CONTINUE',
        requestId,
        now,
      });
    }

    // DISPATCH_DELAY (FUNDED / IN_PRODUCTION; reason + evidence)
    if (ctx.batch.status !== 'FUNDED' && ctx.batch.status !== 'IN_PRODUCTION') {
      throw invalidState('A dispatch delay can be proposed only after the batch is funded.', { status: ctx.batch.status });
    }
    if (previous.some((amendment) => amendment.appliedAt === null)) {
      throw invalidState('A dispatch delay is already waiting for buyer responses.', { reason: 'DELAY_RESPONSE_PENDING' });
    }
    const newEstDispatchBy = new Date(input.newEstDispatchBy);
    const shiftMs = newEstDispatchBy.getTime() - published.estDispatchBy.getTime();
    if (shiftMs <= 0) throw unprocessable('The new dispatch date must be later than the current one.', { issues: [issue('DELAY_NOT_LATER', 'newEstDispatchBy', 'Pick a later date')] });
    const evidence = await this.prisma.asset.count({
      where: { id: { in: input.evidenceAssetIds }, organisationId: tenant.organisationId, uploadCompletedAt: { not: null }, scanStatus: 'CLEAN' },
    });
    if (evidence !== new Set(input.evidenceAssetIds).size) {
      throw unprocessable('Evidence files must be uploaded and scanned first.', { issues: [issue('EVIDENCE_INVALID', 'evidenceAssetIds', 'Upload the evidence again')] });
    }
    const delayDays = Math.ceil(shiftMs / DAY_MS);
    const firstAndShort = previous.length === 0 && delayDays <= limits.maxFirstDelayDays;
    return this.amendWithNewVersion(tenant, ctx.batch, published, {
      type: 'DISPATCH_DELAY',
      reason: input.reason,
      shiftMs,
      shiftCutoff: false,
      evidenceAssetIds: input.evidenceAssetIds,
      buyerResponseDueAt: addDays(now, this.env.DELAY_RESPONSE_DAYS),
      defaultOutcome: firstAndShort ? 'CONTINUE' : 'REFUND',
      requestId,
      now,
    });
  }

  /**
   * Amendments never edit published terms (I-8): they copy the current version into a new major
   * version with shifted dates, supersede the old one and publish the copy, all in one
   * transaction.
   */
  private async amendWithNewVersion(
    tenant: TenantContext,
    batch: Batch,
    published: VersionWithChildren,
    change: {
      type: 'CUTOFF_EXTENSION' | 'DISPATCH_DELAY';
      reason: string;
      shiftMs: number;
      shiftCutoff: boolean;
      evidenceAssetIds: string[];
      buyerResponseDueAt: Date;
      defaultOutcome: 'CONTINUE' | 'REFUND';
      requestId: string;
      now: Date;
    },
  ): Promise<BatchAmendmentDto> {
    const shift = (date: Date) => new Date(date.getTime() + change.shiftMs);
    const dates = {
      cutoffAt: change.shiftCutoff ? shift(published.cutoffAt) : published.cutoffAt,
      estProductionStartAt: change.shiftCutoff ? shift(published.estProductionStartAt) : published.estProductionStartAt,
      estDispatchFrom: shift(published.estDispatchFrom),
      estDispatchBy: shift(published.estDispatchBy),
      dispatchDeadlineAt: shift(published.dispatchDeadlineAt),
    };
    const issues = await this.amendmentIssues(batch, published, dates);
    if (issues.length > 0) throw unprocessable('This change would break the batch limits.', { issues });

    const amendment = await this.prisma.$transaction(async (tx) => {
      const { id: _id, createdAt: _c, updatedAt: _u, tiers, zones, publishedAt: _p, publishedById: _pb, supersededAt: _s, checksumSha256: _cs, snapshot: _snap, ...fields } = published;
      const next = await tx.batchTermsVersion.create({
        data: {
          ...fields,
          ...dates,
          major: published.major + 1,
          minor: 0,
          status: 'DRAFT',
          snapshot: {},
        } as Prisma.BatchTermsVersionUncheckedCreateInput,
      });
      await tx.batchTier.createMany({
        data: tiers.map((tier) => ({
          termsVersionId: next.id,
          batchId: batch.id,
          organisationId: batch.organisationId,
          variantId: tier.variantId,
          code: tier.code,
          label: tier.label,
          unitsPerItem: tier.unitsPerItem,
          priceMinor: tier.priceMinor,
          mrpMinor: tier.mrpMinor,
          maxQtyPerBuyer: tier.maxQtyPerBuyer,
          maxItems: tier.maxItems,
          sortOrder: tier.sortOrder,
        })),
      });
      await tx.batchDeliveryZone.createMany({
        data: zones.map((zone) => ({
          termsVersionId: next.id,
          batchId: batch.id,
          organisationId: batch.organisationId,
          code: zone.code,
          label: zone.label,
          rule: zone.rule as Prisma.InputJsonValue,
          deliveryFeeMinor: zone.deliveryFeeMinor,
          estTransitDays: zone.estTransitDays,
          sortOrder: zone.sortOrder,
        })),
      });
      const full = await tx.batchTermsVersion.findUniqueOrThrow({ where: { id: next.id }, include: VERSION_INCLUDE });
      const previousSnapshot = (published.snapshot ?? {}) as Record<string, unknown>;
      const withDraft = { ...full, snapshot: { draft: { faq: previousSnapshot.faq ?? [], zoneDays: zoneDaysOf(previousSnapshot) } } };
      const snapshot = await this.snapshots.build(tx, batch, withDraft as VersionWithChildren, { acknowledgedNetProceeds: true });
      await tx.batchTermsVersion.update({ where: { id: published.id }, data: { status: 'SUPERSEDED', supersededAt: change.now } });
      await tx.batchTermsVersion.update({
        where: { id: next.id },
        data: { status: 'PUBLISHED', snapshot: snapshot as Prisma.InputJsonValue, checksumSha256: termsChecksum(snapshot), publishedAt: change.now, publishedById: tenant.userId },
      });
      await tx.batch.update({ where: { id: batch.id }, data: { currentTermsVersionId: next.id } });
      const created = await tx.batchAmendment.create({
        data: {
          batchId: batch.id,
          organisationId: batch.organisationId,
          type: change.type,
          fromValue: { termsVersionId: published.id, cutoffAt: iso(published.cutoffAt), estDispatchBy: iso(published.estDispatchBy) },
          toValue: { termsVersionId: next.id, cutoffAt: iso(dates.cutoffAt), estDispatchBy: iso(dates.estDispatchBy) },
          reason: change.reason,
          evidenceAssetIds: change.evidenceAssetIds,
          buyerResponseDueAt: change.buyerResponseDueAt,
          defaultOutcome: change.defaultOutcome,
          // A dispatch delay stays pending (appliedAt null) until its buyer response window closes;
          // the money sweep then applies the default outcome to buyers who did not answer and stamps it.
          appliedAt: change.type === 'DISPATCH_DELAY' ? null : change.now,
          createdById: tenant.userId,
        },
      });
      if (change.type === 'DISPATCH_DELAY') {
        await this.outbox.append(tx, { eventType: 'batch.delay_proposed', aggregateId: batch.id, payload: { batchId: batch.id, newEstDispatchBy: iso(dates.estDispatchBy) } });
        // Every buyer still holding the batch gets a CONTINUE/REFUND choice until the due date.
        const affected = await tx.preorder.findMany({ where: { batchId: batch.id, status: { in: ['CONFIRMED', 'LOCKED'] } }, select: { id: true } });
        for (const preorder of affected) {
          await this.outbox.append(tx, {
            eventType: 'preorder.amendment_response_due',
            aggregateId: preorder.id,
            payload: { preorderId: preorder.id, dueAt: iso(change.buyerResponseDueAt) },
          });
        }
      }
      if (change.type === 'CUTOFF_EXTENSION') {
        await this.outbox.append(tx, {
          eventType: 'batch.cutoff_extended',
          aggregateId: batch.id,
          payload: { batchId: batch.id, amendmentId: created.id, previousCutoffAt: iso(published.cutoffAt), newCutoffAt: iso(dates.cutoffAt) },
        });
      }
      await this.audit.record(tx, {
        actorId: tenant.userId,
        organisationId: batch.organisationId,
        action: change.type === 'CUTOFF_EXTENSION' ? 'batch.cutoff_extended' : 'batch.delay_proposed',
        resourceType: 'Batch',
        resourceId: batch.id,
        requestId: change.requestId,
        metadata: { amendmentId: created.id, fromTermsVersionId: published.id, toTermsVersionId: next.id, shiftDays: Math.round(change.shiftMs / DAY_MS) },
      });
      return created;
    });
    return toAmendmentDto(amendment, amendmentTermsVersionId(amendment));
  }

  private async amendmentIssues(
    batch: Batch,
    published: VersionWithChildren,
    dates: { cutoffAt: Date; estProductionStartAt: Date; estDispatchFrom: Date; estDispatchBy: Date; dispatchDeadlineAt: Date },
  ): Promise<ValidationIssue[]> {
    const limits = this.policy.batchLimits();
    const profile = await this.prisma.sellerProfile.findUniqueOrThrow({ where: { organisationId: batch.organisationId } });
    const lookup = this.batches.pincodeLookup();
    const zones = await Promise.all(
      published.zones.map(async (zone) => ({ code: zone.code, coveredStateCodes: await coveredStates(zone.rule as ZoneRule, lookup), deliveryFeeMinor: zone.deliveryFeeMinor })),
    );
    const relevant = new Set(['HARD_HOLDING_TOO_LONG', 'DISPATCH_WINDOW_INVALID', 'DISPATCH_BEFORE_CUTOFF']);
    return batchTermsViolations(
      {
        targetCapitalMinor: published.targetCapitalMinor,
        sellerMaxBatchTargetMinor: published.targetCapitalMinor,
        moqUnits: published.moqUnits,
        maxUnits: published.maxUnits,
        maxUnitsPerBuyer: published.maxUnitsPerBuyer,
        tiers: published.tiers.map((tier) => ({ priceMinor: tier.priceMinor, mrpMinor: tier.mrpMinor, unitsPerItem: tier.unitsPerItem, maxQtyPerBuyer: tier.maxQtyPerBuyer })),
        zones,
        gstMode: (profile.gstMode ?? 'UNREGISTERED_ENROLLED') as GstRegistrationMode,
        sellerStateCode: profile.gstStateCode,
        opensAt: published.opensAt,
        ...dates,
        maxPreorderTotalMinor: published.maxPreorderTotalMinor,
      },
      { ...limits, maxLiveWindowDays: limits.maxLiveWindowDays + limits.maxCutoffExtensionDays, plannedHoldingMaxDays: limits.hardHoldingMaxDays },
    )
      .filter((violation) => relevant.has(violation.code))
      .map((violation) => violationIssue(violation.code, violation.path));
  }

  // ---------------------------------------------------------------------------------------
  // Cancellation
  // ---------------------------------------------------------------------------------------

  async cancel(tenant: TenantContext, batchId: string, input: CancelBatchInput, requestId: string): Promise<BatchDetailDto> {
    const ctx = await this.batches.context(this.prisma, tenant.organisationId, batchId);
    if (!SELLER_CANCELLABLE_STATUSES.includes(ctx.batch.status as BatchStatus)) {
      throw invalidState(
        ['FUNDED', 'IN_PRODUCTION'].includes(ctx.batch.status)
          ? 'A funded batch can only be cancelled by HunchLabs support, so every buyer is refunded in full.'
          : `A ${ctx.batch.status} batch cannot be cancelled.`,
        { status: ctx.batch.status },
      );
    }
    await this.cancelBatch(batchId, { actorId: tenant.userId, actorType: 'USER', requestId, reason: input.reason });
    return this.batches.detail(tenant.organisationId, batchId);
  }

  /** Shared by seller cancel and admin force-cancel. Emits `batch.cancelled` for the money module. */
  async cancelBatch(batchId: string, actor: CancelActor): Promise<void> {
    const totals = (await this.progress.readTotals([batchId])).get(batchId);
    await this.prisma.$transaction(async (tx) => {
      const batch = await this.lockBatch(tx, batchId);
      const from = batch.status as BatchStatus;
      if (!BATCH_TRANSITIONS[from].includes('CANCELLED')) throw invalidState(`A ${from} batch cannot be cancelled.`, { status: from });
      const now = new Date();
      await tx.batch.update({
        where: { id: batchId },
        data: { status: 'CANCELLED', cancelledAt: now, cancelReason: actor.reason.slice(0, 500), cancelledById: actor.actorId },
      });
      // A draft never reached buyers: drop its open review case.
      await tx.moderationCase.updateMany({
        where: { subjectType: 'BATCH_TERMS', subjectId: batchId, status: { in: ['OPEN', 'IN_REVIEW'] } },
        data: { status: 'CLOSED', closedAt: now },
      });
      await this.outbox.append(tx, {
        eventType: 'batch.cancelled',
        aggregateId: batchId,
        payload: {
          batchId,
          committedCapitalMinor: minorToNumber(totals?.committedCapitalMinor ?? 0n),
          preorderCount: totals?.confirmedPreorderCount ?? 0,
        },
      });
      await this.audit.record(tx, {
        actorId: actor.actorId,
        actorType: actor.actorType,
        organisationId: batch.organisationId,
        action: actor.actorType === 'STAFF' ? 'admin.batch.force_cancelled' : 'batch.cancelled',
        resourceType: 'Batch',
        resourceId: batchId,
        requestId: actor.requestId,
        reason: actor.reason,
        metadata: { from },
      });
    });
  }

  /** Admin force-fail (fraud, compliance): LIVE/PAUSED/CLOSING/COLLECTING → FAILED; money refunds. */
  async forceFail(batchId: string, actor: Omit<CancelActor, 'actorType'>): Promise<void> {
    const totals = (await this.progress.readTotals([batchId])).get(batchId);
    await this.prisma.$transaction(async (tx) => {
      const batch = await this.lockBatch(tx, batchId);
      const from = batch.status as BatchStatus;
      if (!BATCH_TRANSITIONS[from].includes('FAILED')) throw invalidState(`A ${from} batch cannot be failed.`, { status: from });
      const now = new Date();
      await tx.batch.update({ where: { id: batchId }, data: { status: 'FAILED', failedAt: now, closedAt: batch.closedAt ?? now } });
      await this.outbox.append(tx, {
        eventType: 'batch.failed',
        aggregateId: batchId,
        payload: {
          batchId,
          committedCapitalMinor: minorToNumber(totals?.committedCapitalMinor ?? 0n),
          preorderCount: totals?.confirmedPreorderCount ?? 0,
        },
      });
      await this.audit.record(tx, {
        actorId: actor.actorId,
        actorType: 'STAFF',
        organisationId: batch.organisationId,
        action: 'admin.batch.force_failed',
        resourceType: 'Batch',
        resourceId: batchId,
        requestId: actor.requestId,
        reason: actor.reason,
        metadata: { from },
      });
    });
  }

  /** Admin risk hold: blocks resume and publish; checkout and releases read `riskHold`. */
  async setRiskHold(batchId: string, hold: boolean, actor: Omit<CancelActor, 'actorType'>): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const batch = await this.lockBatch(tx, batchId);
      if (batch.riskHold === hold) return;
      await tx.batch.update({ where: { id: batchId }, data: { riskHold: hold } });
      await this.audit.record(tx, {
        actorId: actor.actorId,
        actorType: 'STAFF',
        organisationId: batch.organisationId,
        action: hold ? 'admin.batch.risk_hold_set' : 'admin.batch.risk_hold_released',
        resourceType: 'Batch',
        resourceId: batchId,
        requestId: actor.requestId,
        reason: actor.reason,
        metadata: { status: batch.status },
      });
    });
  }

  // ---------------------------------------------------------------------------------------
  // Progress (seller)
  // ---------------------------------------------------------------------------------------

  async sellerProgress(organisationId: string, batchId: string): Promise<BatchProgressDto> {
    const ctx = await this.batches.context(this.prisma, organisationId, batchId);
    const version = ctx.published ?? ctx.draft;
    if (!version) throw notFound('This batch has no terms.');
    const facts = await this.progress.readProgress(batchId);
    const maxUnits = ctx.batch.maxUnits ?? version.maxUnits;
    return {
      batchId,
      status: ctx.batch.status,
      targetCapitalMinor: minorToNumber(version.targetCapitalMinor),
      counters: countersOf(facts),
      pctBps: fundingProgressBps(facts.committedCapitalMinor, version.targetCapitalMinor),
      maxUnits,
      remainingUnits: Math.max(0, maxUnits - facts.committedUnits - facts.reservedUnits),
      byTier: facts.byTier.map((row) => ({ ...row, capitalMinor: minorToNumber(row.capitalMinor) })),
      byZone: facts.byZone.map((row) => ({ ...row })),
      byChannel: facts.byChannel.map((row) => ({ ...row, capitalMinor: minorToNumber(row.capitalMinor) })),
      heldPreorderCount: facts.heldPreorderCount,
      updatedAt: iso(facts.asOf),
    };
  }

  // ---------------------------------------------------------------------------------------
  // helpers
  // ---------------------------------------------------------------------------------------

  private async transition(
    tenant: TenantContext,
    batchId: string,
    from: BatchStatus[],
    to: BatchStatus,
    requestId: string,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    const ctx = await this.batches.context(this.prisma, tenant.organisationId, batchId);
    const current = ctx.batch.status as BatchStatus;
    if (!from.includes(current)) throw invalidState(`A ${current} batch cannot move to ${to}.`, { status: current });
    assertBatchTransition(current, to);
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.batch.updateMany({ where: { id: batchId, status: current }, data: { status: to } });
      if (updated.count !== 1) throw invalidState('The batch changed. Reload and try again.');
      await this.audit.record(tx, {
        actorId: tenant.userId,
        organisationId: tenant.organisationId,
        action: to === 'PAUSED' ? 'batch.paused' : 'batch.resumed',
        resourceType: 'Batch',
        resourceId: batchId,
        requestId,
        ...(typeof metadata.reason === 'string' ? { reason: metadata.reason } : {}),
        metadata: { from: current, to },
      });
    });
  }

  private requirePublished(published: VersionWithChildren | null): VersionWithChildren {
    if (!published) throw invalidState('This batch has not been published.');
    return published;
  }

  private async lockBatch(tx: PrismaTx, batchId: string): Promise<Batch> {
    await tx.$queryRaw`SELECT id FROM batches WHERE id = ${batchId}::uuid FOR UPDATE`;
    const batch = await tx.batch.findUnique({ where: { id: batchId } });
    if (!batch) throw notFound('Batch not found.');
    return batch;
  }

  private async lockSlug(tx: PrismaTx, organisationId: string, now: Date): Promise<void> {
    await tx.organisation.updateMany({ where: { id: organisationId, slugLockedAt: null }, data: { slugLockedAt: now } });
  }
}

function publishBlocked(blockers: string[], issues: ValidationIssue[], caps: { liveBatchCount: number; maxLiveBatches: number }): ApiException {
  const details = { blockers, issues, ...caps };
  if (blockers.includes('SELLER_LIVE_BATCH_LIMIT')) {
    return new ApiException(HttpStatus.CONFLICT, 'SELLER_CAP_EXCEEDED', 'You have reached the number of live batches your seller tier allows.', details);
  }
  if (blockers.includes('SELLER_NOT_VERIFIED')) {
    return new ApiException(HttpStatus.CONFLICT, 'SELLER_NOT_VERIFIED', 'Your business verification must be approved before publishing.', details);
  }
  return new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, 'SEMANTIC_VALIDATION_ERROR', 'This batch cannot be published yet.', details);
}

function amendmentTermsVersionId(amendment: BatchAmendment): string | null {
  const to = (amendment.toValue ?? {}) as Record<string, unknown>;
  return typeof to.termsVersionId === 'string' ? to.termsVersionId : null;
}

function zoneDaysOf(snapshot: Record<string, unknown>): Record<string, { min: number | null; max: number | null }> {
  const zones = Array.isArray(snapshot.zones) ? (snapshot.zones as Array<Record<string, unknown>>) : [];
  return Object.fromEntries(
    zones.map((zone) => [
      String(zone.code),
      { min: typeof zone.estDeliveryDaysMin === 'number' ? zone.estDeliveryDaysMin : null, max: typeof zone.estTransitDays === 'number' ? zone.estTransitDays : null },
    ]),
  );
}

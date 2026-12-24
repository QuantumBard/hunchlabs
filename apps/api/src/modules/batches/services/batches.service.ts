import { Inject, Injectable } from '@nestjs/common';
import type { TenantContext } from '@hunchlabs/auth';
import type { ApiEnv } from '@hunchlabs/config';
import {
  COMPLIANCE_SCHEMAS,
  type BatchDetailDto,
  type BatchDto,
  type BatchListQuery,
  type BatchPreviewDto,
  type CreateBatchInput,
  type NetProceedsDto,
  type PageInfo,
  type ReplaceBatchTiersInput,
  type ReplaceBatchZonesInput,
  type SubmitBatchInput,
  type UpdateBatchTermsInput,
  type ZoneRule,
} from '@hunchlabs/contracts';
import type { Batch, Prisma } from '@hunchlabs/database';
import {
  assertBatchTransition,
  type BatchStatus,
  type BatchTermsViolationCode,
  batchTermsViolations,
  buildReleasePolicy,
  computeNetProceeds,
  computeTrancheBreakdown,
  type GstRegistrationMode,
  type ReleasePolicy,
  releasePolicyViolations,
  type SellerTier,
} from '@hunchlabs/domain';

import { notFound } from '../../../common/errors/api.exception';
import { API_ENV } from '../../../config/api-config.module';
import { AuditService } from '../../../infrastructure/platform/audit.service';
import { OutboxService } from '../../../infrastructure/platform/outbox.service';
import { PrismaService, type PrismaTx } from '../../../infrastructure/prisma/prisma.service';
import { asComplianceSchemaId } from '../../catalog/catalog.mappers';
import { ModerationCaseService } from '../../moderation/core/moderation-case.service';
import { SellerPolicyService } from '../../sellers/services/seller-policy.service';
import { conflict, invalidState, isUniqueViolation, issue, unprocessable, type ValidationIssue } from '../../sellers/shared/http';
import { afterCursorWhere, decodeCursor, HOUR_MS, pageOf } from '../../sellers/shared/values';
import {
  coveredStates,
  DEFAULT_ZONE_TRANSIT_DAYS,
  defaultTermsDates,
  dispatchDeadline,
  generatePublicCode,
  type PincodeLookup,
  RETURN_WINDOW_DAYS,
  structuralDateIssues,
  type TermsDates,
  termsChecksum,
} from '../batch-terms.helpers';
import { type DraftExtras, draftExtras, toBatchDetailDto, toBatchDto, VERSION_INCLUDE, type VersionWithChildren } from '../batches.mappers';
import { BatchProgressReaderRegistry, emptyBatchProgressTotals } from '../progress/batch-progress.port';
import { TermsSnapshotBuilder } from './terms-snapshot';

/** Batch statuses whose DRAFT terms the seller may edit. */
export const EDITABLE_BATCH_STATUSES: ReadonlySet<string> = new Set(['DRAFT', 'CHANGES_REQUESTED']);
/** Statuses that count against `SellerProfile.maxLiveBatches`. */
export const LIVE_LIKE_STATUSES: readonly BatchStatus[] = ['SCHEDULED', 'LIVE', 'PAUSED', 'CLOSING', 'COLLECTING'];

const DEFAULT_TARGET_MINOR = 5_000_000n; // ₹50,000 starting point, capped by the seller tier
const DEFAULT_MOQ = 100;
const DEFAULT_MAX_UNITS = 300;
const DEFAULT_MAX_PER_BUYER = 10;
const SUBMIT_MIN_CUTOFF_NOTICE_HOURS = 72;

export const VIOLATION_MESSAGES: Readonly<Record<BatchTermsViolationCode, string>> = {
  TARGET_NOT_POSITIVE: 'Set a batch goal above zero.',
  TARGET_ABOVE_SELLER_CAP: 'The batch goal is above your current seller cap.',
  TARGET_BELOW_MIN_TIER_MULTIPLE: 'The batch goal must be at least 10 × the lowest tier price.',
  MOQ_INVALID: 'Set a minimum order quantity of at least 1.',
  MAX_UNITS_BELOW_MOQ: 'Maximum units must be at least the MOQ.',
  MAX_UNITS_ABOVE_MOQ_MULTIPLE: 'Maximum units can be at most 3 × the MOQ.',
  MAX_UNITS_PER_BUYER_INVALID: 'The per-buyer limit must be between 1 and the maximum units.',
  TIER_COUNT_OUT_OF_RANGE: 'Add between 1 and 5 tiers.',
  TIER_PRICE_NOT_POSITIVE: 'Tier prices must be above zero.',
  TIER_PRICE_ABOVE_MRP: 'A tier price cannot exceed its MRP.',
  TIER_UNITS_INVALID: 'Units per item must be at least 1.',
  TIER_MAX_QTY_INVALID: 'The per-buyer tier quantity must be at least 1.',
  TIER_PRICE_ABOVE_PREORDER_CAP: 'With an advance release, each tier must fit within the pre-order cap.',
  NO_ZONES: 'Add at least one delivery zone.',
  ZONE_EMPTY: 'This zone does not cover any known PIN code.',
  DUPLICATE_ZONE_CODE: 'Zone codes must be unique.',
  ZONE_FEE_NEGATIVE: 'Delivery fees cannot be negative.',
  ZONE_OUTSIDE_HOME_STATE: 'Without regular GST registration you can only deliver within your home state.',
  LIVE_WINDOW_TOO_SHORT: 'The batch must stay open for at least 7 days.',
  LIVE_WINDOW_TOO_LONG: 'The batch can stay open for at most 30 days.',
  CUTOFF_NOT_END_OF_DAY_IST: 'The cutoff must be 23:59:59 IST.',
  PRODUCTION_START_TOO_LATE: 'Production must start within 7 days of the cutoff.',
  DISPATCH_WINDOW_INVALID: 'Dispatch start must be before dispatch end.',
  DISPATCH_BEFORE_CUTOFF: 'Dispatch cannot start before the cutoff.',
  DISPATCH_TOO_LATE: 'Estimated dispatch must be within 45 days of the cutoff.',
  DISPATCH_DEADLINE_MISMATCH: 'The dispatch deadline must be 7 days after the estimated dispatch date.',
  PLANNED_HOLDING_TOO_LONG: 'Buyers would wait more than the planned maximum from payment to dispatch.',
  HARD_HOLDING_TOO_LONG: 'Including one allowed delay, buyers would wait beyond the hard ceiling.',
};

export const violationIssue = (code: string, path: string, message?: string): ValidationIssue =>
  issue(code, path.replace(/\[(\d+)\]/g, '.$1'), message ?? VIOLATION_MESSAGES[code as BatchTermsViolationCode] ?? code);

export interface BatchContext {
  batch: Batch;
  draft: VersionWithChildren | null;
  published: VersionWithChildren | null;
}

@Injectable()
export class BatchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    private readonly cases: ModerationCaseService,
    private readonly policy: SellerPolicyService,
    private readonly progress: BatchProgressReaderRegistry,
    private readonly snapshots: TermsSnapshotBuilder,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  // ---------------------------------------------------------------------------------------
  // Reads
  // ---------------------------------------------------------------------------------------

  async context(client: PrismaTx | PrismaService, organisationId: string | null, batchId: string): Promise<BatchContext> {
    const batch = await client.batch.findFirst({ where: { id: batchId, ...(organisationId ? { organisationId } : {}) } });
    if (!batch) throw notFound('Batch not found.');
    const versions = await client.batchTermsVersion.findMany({
      where: { batchId, status: { in: ['DRAFT', 'PUBLISHED'] } },
      include: VERSION_INCLUDE,
    });
    return {
      batch,
      draft: versions.find((version) => version.status === 'DRAFT') ?? null,
      published: versions.find((version) => version.status === 'PUBLISHED') ?? null,
    };
  }

  async detail(organisationId: string | null, batchId: string): Promise<BatchDetailDto> {
    const ctx = await this.context(this.prisma, organisationId, batchId);
    const totals = (await this.progress.readTotals([batchId])).get(batchId);
    return toBatchDetailDto(ctx.batch, totals ?? emptyTotals(batchId), ctx.published, ctx.draft);
  }

  async list(organisationId: string, query: BatchListQuery): Promise<{ data: BatchDto[]; page: PageInfo }> {
    const rows = await this.prisma.batch.findMany({
      where: {
        organisationId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.productId ? { productId: query.productId } : {}),
        ...afterCursorWhere(decodeCursor(query.cursor)),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      include: { currentTerms: { select: { cutoffAt: true, status: true } } },
    });
    const { items, page } = pageOf(rows, query.limit);
    const totals = await this.progress.readTotals(items.map((batch) => batch.id));
    return {
      data: items.map((batch) =>
        toBatchDto(batch, totals.get(batch.id) ?? emptyTotals(batch.id), batch.currentTerms?.status === 'PUBLISHED' ? batch.currentTerms : null),
      ),
      page,
    };
  }

  // ---------------------------------------------------------------------------------------
  // Draft wizard
  // ---------------------------------------------------------------------------------------

  /** `POST /products/:productId/batches`: DRAFT batch + DRAFT terms v1.0 with editable defaults. */
  async create(tenant: TenantContext, productId: string, input: CreateBatchInput, requestId: string): Promise<BatchDetailDto> {
    const { profile } = await this.assertSellerActive(tenant.organisationId);
    if (input.paymentMode === 'UPI_BLOCK') {
      throw unprocessable('UPI block payments are not available yet.', { issues: [issue('PAYMENT_MODE_UNAVAILABLE', 'paymentMode', 'Use HELD_UPFRONT')] });
    }
    const product = await this.prisma.product.findFirst({ where: { id: productId, organisationId: tenant.organisationId } });
    if (!product) throw notFound('Product not found.');
    if (product.status === 'REJECTED' || product.status === 'ARCHIVED') throw invalidState(`A ${product.status} product cannot get a new batch.`);

    const tier = profile.tier as SellerTier;
    const now = new Date();
    const dates = { ...defaultTermsDates(now), ...parseDates(input.terms ?? {}) };
    const limits = this.policy.batchLimits();
    const schemaId = asComplianceSchemaId(product.complianceSchemaId);
    const returnPolicyCode = input.terms?.returnPolicyCode ?? (schemaId ? COMPLIANCE_SCHEMAS[schemaId].returnPolicyCodes[0] : undefined) ?? 'HOME_DAMAGE_48H';
    const release = input.terms?.releasePolicy
      ? toDomainPolicy(input.terms.releasePolicy)
      : buildReleasePolicy(tier, { config: this.policy.releasePolicyConfig(profile.maxAdvanceBpsOverride) });
    const target = input.terms?.targetCapitalMinor !== undefined
      ? BigInt(input.terms.targetCapitalMinor)
      : profile.maxBatchTargetMinor < DEFAULT_TARGET_MINOR ? profile.maxBatchTargetMinor : DEFAULT_TARGET_MINOR;
    const moqUnits = input.terms?.moqUnits ?? DEFAULT_MOQ;
    const maxUnits = input.terms?.maxUnits ?? Math.max(moqUnits, Math.min(DEFAULT_MAX_UNITS, moqUnits * 3));
    const maxUnitsPerBuyer = input.terms?.maxUnitsPerBuyer ?? Math.min(DEFAULT_MAX_PER_BUYER, maxUnits);

    const issues = [...structuralDateIssues(dates), ...this.capacityIssues(moqUnits, maxUnits), ...this.returnPolicyIssues(schemaId, returnPolicyCode)];
    if (issues.length > 0) throw unprocessable('Some batch terms need fixing.', { issues });
    const feeBook = await this.activeFeeBook();

    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const batch = await this.prisma.$transaction(async (tx) => {
          const last = await tx.batch.findFirst({ where: { productId }, orderBy: { number: 'desc' }, select: { number: true } });
          const created = await tx.batch.create({
            data: {
              organisationId: tenant.organisationId,
              productId,
              number: (last?.number ?? 0) + 1,
              publicCode: generatePublicCode(),
              status: 'DRAFT',
              paymentMode: input.paymentMode,
              createdById: tenant.userId,
            },
          });
          await tx.batchTermsVersion.create({
            data: {
              batchId: created.id,
              organisationId: tenant.organisationId,
              major: 1,
              minor: 0,
              status: 'DRAFT',
              targetCapitalMinor: target,
              moqUnits,
              maxUnits,
              maxUnitsPerBuyer,
              ...dates,
              dispatchDeadlineAt: dispatchDeadline(dates.estDispatchBy, limits),
              refundPolicyCode: input.terms?.refundPolicyCode ?? 'PLATFORM_STANDARD_V1',
              returnPolicyCode,
              returnWindowDays: RETURN_WINDOW_DAYS[returnPolicyCode] ?? 7,
              ...policyColumns(release),
              platformFeeBookId: feeBook.id,
              platformFeeBookVersion: feeBook.version,
              commissionBps: feeBook.commissionBps,
              buyerTermsDocVersion: this.env.CURRENT_TERMS_VERSION,
              snapshot: { draft: { faq: input.terms?.faq ?? [] } } as Prisma.InputJsonValue,
            },
          });
          await this.audit.record(tx, {
            actorId: tenant.userId,
            organisationId: tenant.organisationId,
            action: 'batch.created',
            resourceType: 'Batch',
            resourceId: created.id,
            requestId,
            metadata: { productId, number: created.number },
          });
          return created;
        });
        return this.detail(tenant.organisationId, batch.id);
      } catch (error) {
        if (isUniqueViolation(error) && attempt < 4) continue; // publicCode or number race: retry
        throw error;
      }
    }
    throw conflict('Could not allocate a batch number. Try again.');
  }

  /** `PATCH /batches/:batchId/terms`: edits the DRAFT version only. */
  async updateTerms(tenant: TenantContext, batchId: string, input: UpdateBatchTermsInput, requestId: string): Promise<BatchDetailDto> {
    const { profile } = await this.assertSellerActive(tenant.organisationId);
    const ctx = await this.context(this.prisma, tenant.organisationId, batchId);
    const draft = this.editableDraft(ctx);
    const product = await this.prisma.product.findUniqueOrThrow({ where: { id: ctx.batch.productId } });

    const dates: TermsDates = {
      opensAt: draft.opensAt,
      cutoffAt: draft.cutoffAt,
      estProductionStartAt: draft.estProductionStartAt,
      estDispatchFrom: draft.estDispatchFrom,
      estDispatchBy: draft.estDispatchBy,
      ...parseDates(input),
    };
    const moqUnits = input.moqUnits ?? draft.moqUnits;
    const maxUnits = input.maxUnits ?? draft.maxUnits;
    const returnPolicyCode = input.returnPolicyCode ?? draft.returnPolicyCode;
    const issues = [
      ...structuralDateIssues(dates),
      ...this.capacityIssues(moqUnits, maxUnits),
      ...this.returnPolicyIssues(asComplianceSchemaId(product.complianceSchemaId), returnPolicyCode),
    ];
    const perBuyer = input.maxUnitsPerBuyer ?? draft.maxUnitsPerBuyer;
    if (perBuyer > maxUnits) issues.push(violationIssue('MAX_UNITS_PER_BUYER_INVALID', 'maxUnitsPerBuyer'));
    if (input.releasePolicy) {
      const violations = releasePolicyViolations(toDomainPolicy(input.releasePolicy), profile.tier as SellerTier, this.policy.releasePolicyConfig(profile.maxAdvanceBpsOverride));
      for (const code of violations) issues.push(issue(code, 'releasePolicy', releaseMessage(code)));
    }
    if (issues.length > 0) throw unprocessable('Some batch terms need fixing.', { issues });

    const extras = draftExtras(draft);
    const data: Prisma.BatchTermsVersionUncheckedUpdateInput = {
      ...(input.targetCapitalMinor !== undefined ? { targetCapitalMinor: BigInt(input.targetCapitalMinor) } : {}),
      ...(input.moqUnits !== undefined ? { moqUnits: input.moqUnits } : {}),
      ...(input.maxUnits !== undefined ? { maxUnits: input.maxUnits } : {}),
      ...(input.maxUnitsPerBuyer !== undefined ? { maxUnitsPerBuyer: input.maxUnitsPerBuyer } : {}),
      ...dates,
      dispatchDeadlineAt: dispatchDeadline(dates.estDispatchBy, this.policy.batchLimits()),
      ...(input.refundPolicyCode !== undefined ? { refundPolicyCode: input.refundPolicyCode } : {}),
      ...(input.returnPolicyCode !== undefined
        ? { returnPolicyCode: input.returnPolicyCode, returnWindowDays: RETURN_WINDOW_DAYS[input.returnPolicyCode] ?? 7 }
        : {}),
      ...(input.releasePolicy ? policyColumns(toDomainPolicy(input.releasePolicy)) : {}),
      ...(input.faq !== undefined ? { snapshot: { draft: { ...extras, faq: input.faq } } as Prisma.InputJsonValue } : {}),
    };
    await this.prisma.$transaction(async (tx) => {
      await tx.batchTermsVersion.update({ where: { id: draft.id }, data });
      await this.audit.record(tx, {
        actorId: tenant.userId,
        organisationId: tenant.organisationId,
        action: 'batch.terms_updated',
        resourceType: 'BatchTermsVersion',
        resourceId: draft.id,
        requestId,
        metadata: { batchId, fields: Object.keys(input) },
      });
    });
    return this.detail(tenant.organisationId, batchId);
  }

  /** `PUT /batches/:batchId/tiers`: replaces the whole set on the DRAFT version. */
  async replaceTiers(tenant: TenantContext, batchId: string, input: ReplaceBatchTiersInput, requestId: string): Promise<BatchDetailDto> {
    await this.assertSellerActive(tenant.organisationId);
    const ctx = await this.context(this.prisma, tenant.organisationId, batchId);
    const draft = this.editableDraft(ctx);
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: input.tiers.map((tier) => tier.variantId) }, productId: ctx.batch.productId, organisationId: tenant.organisationId },
    });
    const issues: ValidationIssue[] = [];
    input.tiers.forEach((tier, index) => {
      const variant = variants.find((candidate) => candidate.id === tier.variantId);
      if (!variant) issues.push(issue('INVALID_VARIANT', ['tiers', String(index), 'variantId'], 'The variant must belong to this product'));
      else if (variant.status !== 'ACTIVE') issues.push(issue('VARIANT_DISCONTINUED', ['tiers', String(index), 'variantId'], 'The variant is discontinued'));
      else if (BigInt(tier.priceMinor) > variant.mrpMinor * BigInt(tier.unitsPerItem)) {
        issues.push(violationIssue('TIER_PRICE_ABOVE_MRP', `tiers[${index}].priceMinor`));
      }
    });
    if (issues.length > 0) throw unprocessable('Some tiers need fixing.', { issues });

    await this.prisma.$transaction(async (tx) => {
      await tx.batchTier.deleteMany({ where: { termsVersionId: draft.id } });
      await tx.batchTier.createMany({
        data: input.tiers.map((tier, index) => {
          const variant = variants.find((candidate) => candidate.id === tier.variantId)!;
          return {
            termsVersionId: draft.id,
            batchId,
            organisationId: tenant.organisationId,
            variantId: tier.variantId,
            code: tier.code,
            label: tier.label,
            unitsPerItem: tier.unitsPerItem,
            priceMinor: BigInt(tier.priceMinor),
            mrpMinor: variant.mrpMinor * BigInt(tier.unitsPerItem),
            maxQtyPerBuyer: tier.maxQtyPerBuyer,
            maxItems: tier.maxItems ?? null,
            sortOrder: index,
          };
        }),
      });
      await this.audit.record(tx, {
        actorId: tenant.userId,
        organisationId: tenant.organisationId,
        action: 'batch.tiers_replaced',
        resourceType: 'BatchTermsVersion',
        resourceId: draft.id,
        requestId,
        metadata: { batchId, codes: input.tiers.map((tier) => tier.code) },
      });
    });
    return this.detail(tenant.organisationId, batchId);
  }

  /** `PUT /batches/:batchId/zones`. Zones match in order; first match wins. */
  async replaceZones(tenant: TenantContext, batchId: string, input: ReplaceBatchZonesInput, requestId: string): Promise<BatchDetailDto> {
    await this.assertSellerActive(tenant.organisationId);
    const ctx = await this.context(this.prisma, tenant.organisationId, batchId);
    const draft = this.editableDraft(ctx);
    const extras = draftExtras(draft);
    const zoneDays: DraftExtras['zoneDays'] = {};
    for (const zone of input.zones) zoneDays[zone.code] = { min: zone.estDeliveryDaysMin ?? null, max: zone.estDeliveryDaysMax ?? null };

    await this.prisma.$transaction(async (tx) => {
      await tx.batchDeliveryZone.deleteMany({ where: { termsVersionId: draft.id } });
      await tx.batchDeliveryZone.createMany({
        data: input.zones.map((zone, index) => ({
          termsVersionId: draft.id,
          batchId,
          organisationId: tenant.organisationId,
          code: zone.code,
          label: zone.label,
          rule: zone.rule as Prisma.InputJsonValue,
          deliveryFeeMinor: BigInt(zone.deliveryFeeMinor),
          estTransitDays: zone.estDeliveryDaysMax ?? zone.estDeliveryDaysMin ?? DEFAULT_ZONE_TRANSIT_DAYS,
          sortOrder: index,
        })),
      });
      await tx.batchTermsVersion.update({ where: { id: draft.id }, data: { snapshot: { draft: { ...extras, zoneDays } } as Prisma.InputJsonValue } });
      await this.audit.record(tx, {
        actorId: tenant.userId,
        organisationId: tenant.organisationId,
        action: 'batch.zones_replaced',
        resourceType: 'BatchTermsVersion',
        resourceId: draft.id,
        requestId,
        metadata: { batchId, codes: input.zones.map((zone) => zone.code) },
      });
    });
    return this.detail(tenant.organisationId, batchId);
  }

  // ---------------------------------------------------------------------------------------
  // Preview, submit and review
  // ---------------------------------------------------------------------------------------

  /** `GET /batches/:batchId/preview`: canonical render + net proceeds + submit blockers. */
  async preview(organisationId: string | null, batchId: string): Promise<BatchPreviewDto> {
    const ctx = await this.context(this.prisma, organisationId, batchId);
    const version = ctx.draft ?? ctx.published;
    if (!version) throw notFound('This batch has no terms.');
    const snapshot =
      version.status === 'DRAFT'
        ? await this.snapshots.build(this.prisma, ctx.batch, version, { acknowledgedNetProceeds: draftExtras(version).acknowledgedNetProceeds === true })
        : ((version.snapshot ?? {}) as Record<string, unknown>);
    const submitBlockers = version.status === 'DRAFT' ? await this.submitIssues(ctx.batch, version) : [];
    return {
      batchId,
      termsVersionId: version.id,
      snapshot,
      netProceeds: await this.netProceeds(ctx.batch, version),
      submitBlockers,
      checksumSha256: version.checksumSha256 ?? termsChecksum(snapshot),
    };
  }

  async netProceeds(batch: Pick<Batch, 'organisationId' | 'productId'>, version: VersionWithChildren): Promise<NetProceedsDto> {
    const [product, profile] = await Promise.all([
      this.prisma.product.findUniqueOrThrow({ where: { id: batch.productId }, select: { gstRateBps: true } }),
      this.prisma.sellerProfile.findUnique({ where: { organisationId: batch.organisationId }, select: { gstMode: true } }),
    ]);
    const gstMode = (profile?.gstMode ?? 'REGULAR') as GstRegistrationMode;
    const proceeds = computeNetProceeds({
      lines: [{ grossMinor: version.targetCapitalMinor, gstRateBps: product.gstRateBps }],
      gstMode,
      schedule: this.policy.feeSchedule(version.commissionBps),
    });
    const toNumber = (value: bigint) => Number(value);
    let tranches: NetProceedsDto['tranches'] = [];
    try {
      const breakdown = computeTrancheBreakdown({ proceeds, policy: domainPolicyOf(version) });
      tranches = [
        { kind: 'ADVANCE', bps: version.advanceBps, amountMinor: toNumber(breakdown.advance.netMinor), releasedWhen: 'When the batch is funded, against a verified supplier purchase order' },
        { kind: 'DISPATCH', bps: version.dispatchBps, amountMinor: toNumber(breakdown.dispatch.netMinor), releasedWhen: 'At the first handover to the courier' },
        { kind: 'HOLDBACK', bps: version.holdbackBps, amountMinor: toNumber(breakdown.holdback.netMinor), releasedWhen: 'After delivery and the return window, with no open grievance' },
      ];
    } catch {
      tranches = [];
    }
    return {
      atCapitalMinor: toNumber(version.targetCapitalMinor),
      commissionBps: version.commissionBps,
      lines: [
        { code: 'GROSS', label: 'Batch goal (GST-inclusive)', amountMinor: toNumber(proceeds.grossMinor) },
        { code: 'COMMISSION', label: 'HunchLabs success fee', amountMinor: -toNumber(proceeds.successFeeMinor) },
        { code: 'GST_ON_COMMISSION', label: 'GST on the success fee', amountMinor: -toNumber(proceeds.gstOnFeeMinor) },
        { code: 'TCS', label: 'TCS (GST, collected for the government)', amountMinor: -toNumber(proceeds.tcsMinor) },
        { code: 'TDS', label: 'TDS (income tax)', amountMinor: -toNumber(proceeds.tdsMinor) },
        { code: 'NET', label: 'You receive', amountMinor: toNumber(proceeds.netToSellerMinor) },
      ],
      netMinor: toNumber(proceeds.netToSellerMinor),
      tranches,
    };
  }

  /** §5.2 / I-10 / I-11 submit checks (also shown as preview blockers). */
  async submitIssues(batch: Batch, version: VersionWithChildren, options: { now?: Date; minCutoffNoticeHours?: number } = {}): Promise<ValidationIssue[]> {
    const now = options.now ?? new Date();
    const [organisation, product] = await Promise.all([
      this.prisma.organisation.findUniqueOrThrow({ where: { id: batch.organisationId }, include: { sellerProfile: true } }),
      this.prisma.product.findUniqueOrThrow({ where: { id: batch.productId }, include: { variants: true } }),
    ]);
    const profile = organisation.sellerProfile!;
    const issues: ValidationIssue[] = [];
    if (organisation.status !== 'ACTIVE' || ['SUSPENDED', 'OFFBOARDED', 'REJECTED'].includes(profile.verificationStatus)) {
      issues.push(issue('SELLER_NOT_ELIGIBLE', 'seller', 'This business cannot submit batches right now'));
    }
    if (product.status !== 'APPROVED' && product.status !== 'IN_REVIEW') {
      issues.push(issue('PRODUCT_NOT_SUBMITTED', 'productId', 'Submit the product for review first'));
    }
    for (const [index, tier] of version.tiers.entries()) {
      const variant = product.variants.find((candidate) => candidate.id === tier.variantId);
      if (!variant || variant.status !== 'ACTIVE') issues.push(issue('VARIANT_DISCONTINUED', ['tiers', String(index), 'variantId'], 'The variant is no longer active'));
    }
    const lookup = this.pincodeLookup();
    const zones = await Promise.all(
      version.zones.map(async (zone) => ({ code: zone.code, coveredStateCodes: await coveredStates(zone.rule as ZoneRule, lookup), deliveryFeeMinor: zone.deliveryFeeMinor })),
    );
    const limits = this.policy.batchLimits();
    const policy = domainPolicyOf(version);
    for (const violation of batchTermsViolations(
      {
        targetCapitalMinor: version.targetCapitalMinor,
        sellerMaxBatchTargetMinor: profile.maxBatchTargetMinor,
        moqUnits: version.moqUnits,
        maxUnits: version.maxUnits,
        maxUnitsPerBuyer: version.maxUnitsPerBuyer,
        tiers: version.tiers.map((tier) => ({ priceMinor: tier.priceMinor, mrpMinor: tier.mrpMinor, unitsPerItem: tier.unitsPerItem, maxQtyPerBuyer: tier.maxQtyPerBuyer })),
        zones,
        gstMode: (profile.gstMode ?? 'UNREGISTERED_ENROLLED') as GstRegistrationMode,
        sellerStateCode: profile.gstStateCode,
        opensAt: version.opensAt,
        cutoffAt: version.cutoffAt,
        estProductionStartAt: version.estProductionStartAt,
        estDispatchFrom: version.estDispatchFrom,
        estDispatchBy: version.estDispatchBy,
        dispatchDeadlineAt: version.dispatchDeadlineAt,
        maxPreorderTotalMinor: version.maxPreorderTotalMinor,
      },
      limits,
    )) {
      issues.push(violationIssue(violation.code, violation.path));
    }
    for (const code of releasePolicyViolations(policy, profile.tier as SellerTier, this.policy.releasePolicyConfig(profile.maxAdvanceBpsOverride))) {
      issues.push(issue(code, 'releasePolicy', releaseMessage(code)));
    }
    const notice = options.minCutoffNoticeHours ?? SUBMIT_MIN_CUTOFF_NOTICE_HOURS;
    if (version.cutoffAt.getTime() < now.getTime() + notice * HOUR_MS) {
      issues.push(issue('CUTOFF_TOO_SOON', 'cutoffAt', `The cutoff must be at least ${notice} hours away`));
    }
    return issues;
  }

  /** `POST /batches/:batchId/submit`: validates and opens `ModerationCase(BATCH_TERMS)`. */
  async submit(tenant: TenantContext, batchId: string, input: SubmitBatchInput, requestId: string): Promise<BatchDetailDto> {
    await this.assertSellerActive(tenant.organisationId);
    const ctx = await this.context(this.prisma, tenant.organisationId, batchId);
    const draft = this.editableDraft(ctx);
    const from = ctx.batch.status as BatchStatus;
    assertBatchTransition(from, 'IN_REVIEW');
    const issues = await this.submitIssues(ctx.batch, draft);
    if (issues.length > 0) throw unprocessable('Fix these before submitting the batch.', { issues });

    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.batch.updateMany({ where: { id: batchId, status: from }, data: { status: 'IN_REVIEW' } });
      if (updated.count !== 1) throw invalidState('The batch changed while submitting. Reload and try again.');
      await tx.batchTermsVersion.update({
        where: { id: draft.id },
        data: {
          snapshot: { draft: { ...draftExtras(draft), acknowledgedNetProceeds: input.acknowledgeNetProceeds, noteToReviewer: input.noteToReviewer ?? null } } as Prisma.InputJsonValue,
        },
      });
      await this.cases.open(tx, {
        subjectType: 'BATCH_TERMS',
        subjectId: batchId,
        organisationId: tenant.organisationId,
        subjectVersion: draft.major,
        checklist: { trigger: 'SUBMITTED', termsVersionId: draft.id, noteToReviewer: input.noteToReviewer ?? null, acknowledgedNetProceeds: true },
      });
      await this.outbox.append(tx, { eventType: 'batch.submitted', aggregateId: batchId, payload: { batchId } });
      await this.audit.record(tx, {
        actorId: tenant.userId,
        organisationId: tenant.organisationId,
        action: 'batch.submitted',
        resourceType: 'Batch',
        resourceId: batchId,
        requestId,
        metadata: { from, termsVersionId: draft.id },
      });
    });
    return this.detail(tenant.organisationId, batchId);
  }

  /** Admin decision on a BATCH_TERMS case (inside the moderation transaction). */
  async applyDecision(tx: PrismaTx, batchId: string, decision: 'APPROVE' | 'REQUEST_CHANGES' | 'REJECT'): Promise<{ from: string; to: string; organisationId: string }> {
    const batch = await tx.batch.findUniqueOrThrow({ where: { id: batchId } });
    const from = batch.status as BatchStatus;
    const to: BatchStatus = decision === 'APPROVE' ? 'APPROVED' : decision === 'REQUEST_CHANGES' ? 'CHANGES_REQUESTED' : 'REJECTED';
    assertBatchTransition(from, to);
    if (to === 'APPROVED') {
      const [profile, product] = await Promise.all([
        tx.sellerProfile.findUniqueOrThrow({ where: { organisationId: batch.organisationId } }),
        tx.product.findUniqueOrThrow({ where: { id: batch.productId } }),
      ]);
      // §3.6: batch approval waits for KYB; the listing must be approved too.
      if (profile.verificationStatus !== 'VERIFIED') throw invalidState('Approve the seller (KYB) before approving their batch.', { blocker: 'SELLER_NOT_VERIFIED' });
      if (product.status !== 'APPROVED') throw invalidState('Approve the product listing before approving its batch.', { blocker: 'PRODUCT_NOT_APPROVED' });
    }
    await tx.batch.update({ where: { id: batchId }, data: { status: to } });
    const eventType = to === 'APPROVED' ? 'batch.approved' : to === 'CHANGES_REQUESTED' ? 'batch.changes_requested' : 'batch.rejected';
    await this.outbox.append(tx, { eventType, aggregateId: batchId, payload: { batchId } });
    return { from, to, organisationId: batch.organisationId };
  }

  // ---------------------------------------------------------------------------------------
  // helpers shared with the lifecycle service
  // ---------------------------------------------------------------------------------------

  async assertSellerActive(organisationId: string) {
    const organisation = await this.prisma.organisation.findUnique({ where: { id: organisationId }, include: { sellerProfile: true } });
    if (!organisation?.sellerProfile) throw notFound('Organisation not found.');
    if (organisation.status !== 'ACTIVE' || ['SUSPENDED', 'OFFBOARDED'].includes(organisation.sellerProfile.verificationStatus)) {
      throw invalidState('This business is suspended; batches are read-only.');
    }
    return { organisation, profile: organisation.sellerProfile };
  }

  pincodeLookup(client: PrismaTx | PrismaService = this.prisma): PincodeLookup {
    return {
      statesForPrefix: async (prefix) =>
        (await client.pincodeDirectory.findMany({ where: { pincode: { startsWith: prefix } }, select: { stateCode: true }, distinct: ['stateCode'], take: 40 })).map(
          (row) => row.stateCode,
        ),
      stateForPincode: async (pincode) => (await client.pincodeDirectory.findUnique({ where: { pincode }, select: { stateCode: true } }))?.stateCode ?? null,
    };
  }

  async activeFeeBook(client: PrismaTx | PrismaService = this.prisma): Promise<{ id: string; version: number; commissionBps: number }> {
    const book = await client.priceBook.findFirst({
      where: { code: 'PLATFORM_FEES_IN', status: 'ACTIVE', effectiveFrom: { lte: new Date() } },
      orderBy: { version: 'desc' },
    });
    if (!book) throw invalidState('No active platform fee book is configured. Contact support.');
    const item = await client.priceBookItem.findUnique({ where: { priceBookId_itemCode: { priceBookId: book.id, itemCode: 'SUCCESS_FEE' } } });
    return { id: book.id, version: book.version, commissionBps: item?.isActive && item.rateBps !== null ? item.rateBps : this.policy.commissionBps };
  }

  editableDraft(ctx: BatchContext): VersionWithChildren {
    if (!EDITABLE_BATCH_STATUSES.has(ctx.batch.status)) {
      throw invalidState(
        ctx.batch.status === 'IN_REVIEW' ? 'The batch is being reviewed. Edit it after the decision.' : `The terms of a ${ctx.batch.status} batch cannot be edited.`,
        { status: ctx.batch.status },
      );
    }
    if (!ctx.draft) throw invalidState('This batch has no draft terms.');
    return ctx.draft;
  }

  private capacityIssues(moqUnits: number, maxUnits: number): ValidationIssue[] {
    return maxUnits < moqUnits ? [violationIssue('MAX_UNITS_BELOW_MOQ', 'maxUnits')] : [];
  }

  private returnPolicyIssues(schemaId: ReturnType<typeof asComplianceSchemaId>, code: string): ValidationIssue[] {
    if (!schemaId) return [];
    const allowed = COMPLIANCE_SCHEMAS[schemaId].returnPolicyCodes as readonly string[];
    return allowed.includes(code) ? [] : [issue('RETURN_POLICY_NOT_ALLOWED', 'returnPolicyCode', `Allowed for this category: ${allowed.join(', ')}`)];
  }
}

function parseDates(input: Partial<Record<keyof TermsDates, string | undefined>>): Partial<TermsDates> {
  const out: Partial<TermsDates> = {};
  for (const key of ['opensAt', 'cutoffAt', 'estProductionStartAt', 'estDispatchFrom', 'estDispatchBy'] as const) {
    const value = input[key];
    if (value !== undefined) out[key] = new Date(value);
  }
  return out;
}

export function toDomainPolicy(policy: {
  advanceBps: number;
  dispatchBps: number;
  holdbackBps: number;
  advanceRequiresPo: boolean;
  buyerProtectionCapMinor: number;
  maxPreorderTotalMinor: number | null;
}): ReleasePolicy {
  return {
    advanceBps: policy.advanceBps,
    dispatchBps: policy.dispatchBps,
    holdbackBps: policy.holdbackBps,
    advanceRequiresPo: policy.advanceRequiresPo,
    buyerProtectionCapMinor: BigInt(policy.buyerProtectionCapMinor),
    maxPreorderTotalMinor: policy.maxPreorderTotalMinor === null ? null : BigInt(policy.maxPreorderTotalMinor),
  };
}

export function domainPolicyOf(version: {
  advanceBps: number;
  dispatchBps: number;
  holdbackBps: number;
  advanceRequiresPo: boolean;
  buyerProtectionCapMinor: bigint;
  maxPreorderTotalMinor: bigint | null;
}): ReleasePolicy {
  return {
    advanceBps: version.advanceBps,
    dispatchBps: version.dispatchBps,
    holdbackBps: version.holdbackBps,
    advanceRequiresPo: version.advanceRequiresPo,
    buyerProtectionCapMinor: version.buyerProtectionCapMinor,
    maxPreorderTotalMinor: version.maxPreorderTotalMinor,
  };
}

function policyColumns(policy: ReleasePolicy) {
  return {
    advanceBps: policy.advanceBps,
    dispatchBps: policy.dispatchBps,
    holdbackBps: policy.holdbackBps,
    advanceRequiresPo: policy.advanceRequiresPo,
    buyerProtectionCapMinor: policy.buyerProtectionCapMinor,
    maxPreorderTotalMinor: policy.maxPreorderTotalMinor,
  };
}

function releaseMessage(code: string): string {
  switch (code) {
    case 'ADVANCE_EXCEEDS_TIER':
      return 'The advance is above what your seller tier allows.';
    case 'HOLDBACK_BELOW_TIER_MINIMUM':
      return 'The holdback is below the minimum for your tier.';
    case 'PREORDER_CAP_REQUIRED_FOR_ADVANCE':
    case 'PREORDER_CAP_EXCEEDS_LIMIT':
    case 'ADVANCE_EXPOSURE_EXCEEDS_BUYER_PROTECTION':
      return 'Batches with an advance must cap each pre-order within Buyer Protection.';
    case 'ADVANCE_REQUIRES_PO':
      return 'An advance is only released against a verified supplier purchase order.';
    default:
      return 'The release split must add up to 100 %.';
  }
}

const emptyTotals = emptyBatchProgressTotals;

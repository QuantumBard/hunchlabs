import { Injectable } from '@nestjs/common';
import type {
  PageInfo,
  PublicBatchCardDto,
  PublicBatchDto,
  PublicBatchListQuery,
  PublicBatchProgress,
  PublicBrandDto,
  PublicProductDto,
  RefundPolicyCode,
  ReturnPolicyCode,
  SellerDisclosureDto,
  SellerTrackRecordDto,
  ServiceabilityDto,
  ShareCodeResolutionDto,
  ZoneRule,
} from '@hunchlabs/contracts';
import type { Asset, BatchStatus, Prisma, ProductMedia } from '@hunchlabs/database';
import { fundingProgressBps, isProgressPublic } from '@hunchlabs/domain';

import { notFound } from '../../common/errors/api.exception';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { coverageSummary, fallbackStateForPin, zoneMatches } from '../batches/batch-terms.helpers';
import { releasePolicyOf, toTierDto, VERSION_INCLUDE, type VersionWithChildren } from '../batches/batches.mappers';
import { emptyBatchProgressTotals, type BatchProgressTotals, BatchProgressReaderRegistry } from '../batches/progress/batch-progress.port';
import { BatchLifecycleService } from '../batches/services/batch-lifecycle.service';
import { formatAddress } from '../batches/services/terms-snapshot';
import { toMediaDto, toVariantDto, unitSalePriceLabel } from '../catalog/catalog.mappers';
import { MediaUrls } from '../catalog/storage/media-urls.service';
import { addDays, afterCursorWhere, decodeCursor, iso, isoOrNull, minorToNumber, pageOf } from '../sellers/shared/values';

/** Published states a buyer can see (never DRAFT … APPROVED or REJECTED). */
export const PUBLIC_BATCH_STATUSES: readonly BatchStatus[] = [
  'SCHEDULED',
  'LIVE',
  'PAUSED',
  'CLOSING',
  'COLLECTING',
  'FUNDED',
  'IN_PRODUCTION',
  'DISPATCHING',
  'DISPATCHED',
  'DELIVERED',
  'SETTLED',
  'FAILED',
  'REFUNDING',
  'REFUNDED',
  'CANCELLED',
];
export const ACTIVE_PUBLIC_STATUSES: readonly BatchStatus[] = ['SCHEDULED', 'LIVE', 'PAUSED', 'CLOSING', 'COLLECTING'];
const LIST_STATUS: Readonly<Record<PublicBatchListQuery['status'], readonly BatchStatus[]>> = {
  live: ['LIVE', 'CLOSING'],
  upcoming: ['SCHEDULED'],
  funded: ['FUNDED', 'IN_PRODUCTION', 'DISPATCHING', 'DISPATCHED'],
  delivered: ['DELIVERED', 'SETTLED'],
};
const PAST_LIMIT = 20;

/**
 * What `toSellerDisclosure` reads: the seller profile (legal name, address, customer care and the
 * grievance officer) and verified FSSAI licences. Nothing else about the organisation goes public.
 */
const DISCLOSURE_ORG_INCLUDE = {
  sellerProfile: { include: { registeredAddress: true } },
  complianceLicences: {
    where: { licenceType: 'FSSAI', verificationStatus: 'VERIFIED' as const },
    orderBy: { updatedAt: 'desc' as const },
    select: { number: true, validUntil: true },
  },
} satisfies Prisma.OrganisationInclude;
type OrgWithSeller = Prisma.OrganisationGetPayload<{ include: typeof DISCLOSURE_ORG_INCLUDE }>;
type MediaWithAsset = ProductMedia & { asset: Asset };

const CARD_INCLUDE = {
  currentTerms: { include: { tiers: { select: { priceMinor: true } } } },
  product: {
    include: {
      category: { select: { slug: true } },
      organisation: { include: { sellerProfile: { select: { verificationStatus: true } } } },
      media: { where: { role: 'PRIMARY' as const, moderationStatus: 'APPROVED' as const }, orderBy: { displayOrder: 'asc' as const }, take: 1, include: { asset: true } },
    },
  },
} satisfies Prisma.BatchInclude;
type CardBatch = Prisma.BatchGetPayload<{ include: typeof CARD_INCLUDE }>;

/**
 * Public storefront reads (Plan 02 §11.5, Plan 03 D11). Every DTO here is built from seller
 * business disclosures, published terms and aggregate counters only: never buyer data, never
 * KYB material (PAN, bank details, documents), never interest-list contacts.
 */
@Injectable()
export class PublicBatchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly progress: BatchProgressReaderRegistry,
    private readonly media: MediaUrls,
    private readonly lifecycle: BatchLifecycleService,
  ) {}

  async list(query: PublicBatchListQuery): Promise<{ data: PublicBatchCardDto[]; page: PageInfo }> {
    const rows = await this.prisma.batch.findMany({
      where: {
        status: { in: [...LIST_STATUS[query.status]] },
        currentTerms: { is: { status: 'PUBLISHED' } },
        product: { organisation: { status: 'ACTIVE' }, ...(query.category ? { category: { slug: query.category } } : {}) },
        ...afterCursorWhere(decodeCursor(query.cursor)),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      include: CARD_INCLUDE,
    });
    const { items, page } = pageOf(rows, query.limit);
    return { data: await this.cards(items), page };
  }

  async brand(orgSlug: string): Promise<PublicBrandDto> {
    const organisation = await this.publicOrganisation(orgSlug);
    const [batches, products, logo] = await Promise.all([
      this.prisma.batch.findMany({
        where: { organisationId: organisation.id, status: { in: [...PUBLIC_BATCH_STATUSES] }, publishedAt: { not: null } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 50,
        include: CARD_INCLUDE,
      }),
      this.prisma.product.findMany({
        where: { organisationId: organisation.id, status: 'APPROVED' },
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: { media: { where: { role: 'PRIMARY', moderationStatus: 'APPROVED' }, orderBy: { displayOrder: 'asc' }, take: 1, include: { asset: true } } },
      }),
      organisation.logoAssetId ? this.prisma.asset.findUnique({ where: { id: organisation.logoAssetId } }) : Promise.resolve(null),
    ]);
    const cards = await this.cards(batches);
    return {
      organisationSlug: organisation.slug,
      displayName: organisation.displayName,
      logoUrl: logo && logo.moderationStatus !== 'REJECTED' ? this.media.publicUrl(logo, 'APPROVED') : null,
      website: safeUrl(organisation.website),
      disclosures: toSellerDisclosure(organisation),
      activeBatches: cards.filter((card) => ACTIVE_PUBLIC_STATUSES.includes(card.status)),
      pastBatches: cards.filter((card) => !ACTIVE_PUBLIC_STATUSES.includes(card.status)).slice(0, PAST_LIMIT),
      products: products.map((product) => ({
        id: product.id,
        slug: product.slug,
        title: product.title,
        primaryImageUrl: this.primaryImage(product.media),
      })),
    };
  }

  async product(orgSlug: string, productSlug: string): Promise<PublicProductDto> {
    const organisation = await this.publicOrganisation(orgSlug);
    const product = await this.prisma.product.findFirst({
      where: { organisationId: organisation.id, slug: productSlug, OR: [{ status: 'APPROVED' }, { status: 'IN_REVIEW', approvedAt: { not: null } }] },
      include: {
        variants: { where: { status: 'ACTIVE' }, orderBy: { createdAt: 'asc' } },
        media: { where: { moderationStatus: 'APPROVED' }, orderBy: [{ role: 'asc' }, { displayOrder: 'asc' }], include: { asset: true } },
      },
    });
    if (!product) throw notFound('Product not found.');
    const batches = await this.prisma.batch.findMany({
      where: { productId: product.id, status: { in: [...PUBLIC_BATCH_STATUSES] }, publishedAt: { not: null } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 30,
      include: CARD_INCLUDE,
    });
    const cards = await this.cards(batches);
    const attributes = (product.complianceAttributes ?? {}) as Record<string, unknown>;
    return {
      id: product.id,
      slug: product.slug,
      title: product.title,
      brandName: product.brandName,
      shortDescription: product.shortDescription,
      description: product.description,
      story: product.story,
      countryOfOrigin: product.countryOfOrigin,
      disclosures: {
        ...attributes,
        manufacturer: { name: product.manufacturerName, address: product.manufacturerAddress },
        packer: product.packerName ? { name: product.packerName, address: product.packerAddress } : null,
        countryOfOrigin: product.countryOfOrigin,
        hsnCode: product.hsnCode,
      },
      variants: product.variants.map((variant) => {
        const { status: _status, ...dto } = toVariantDto(variant);
        return dto;
      }),
      media: product.media
        .map((item) => ({ item, url: this.media.publicUrl(item.asset, item.moderationStatus) }))
        .filter((entry) => entry.url !== null)
        .map(({ item, url }) => {
          const { moderationStatus: _moderation, ...dto } = toMediaDto(item, url);
          return dto;
        }),
      seller: toSellerDisclosure(organisation),
      activeBatch: cards.find((card) => ACTIVE_PUBLIC_STATUSES.includes(card.status)) ?? null,
      pastBatches: cards.filter((card) => !ACTIVE_PUBLIC_STATUSES.includes(card.status)).slice(0, PAST_LIMIT),
    };
  }

  async byPublicCode(publicCode: string): Promise<ShareCodeResolutionDto> {
    const batch = await this.prisma.batch.findUnique({ where: { publicCode: publicCode.toUpperCase() }, select: { id: true } });
    if (!batch) throw notFound('Batch not found.');
    const dto = await this.batch(batch.id);
    const product = await this.prisma.product.findUniqueOrThrow({ where: { id: dto.product.id }, select: { slug: true } });
    return {
      publicCode: dto.publicCode,
      batchId: dto.id,
      status: dto.status,
      // Web page URL (apps/web/src/app/brands/[orgSlug]/[productSlug]; sitemap uses the same form),
      // not the API's /public/brands/:org/products/:product data route.
      canonicalPath: `/brands/${dto.seller.organisationSlug}/${product.slug}`,
      batch: dto,
    };
  }

  /** Full public batch page. Opens a due SCHEDULED batch first (the worker may lag). */
  async batch(batchId: string): Promise<PublicBatchDto> {
    let batch = await this.prisma.batch.findUnique({ where: { id: batchId } });
    if (!batch || !batch.publishedAt || !PUBLIC_BATCH_STATUSES.includes(batch.status)) throw notFound('Batch not found.');
    if (batch.status === 'SCHEDULED' && (await this.lifecycle.openIfDue(batchId))) {
      batch = await this.prisma.batch.findUniqueOrThrow({ where: { id: batchId } });
    }
    const [version, product, facts, updates] = await Promise.all([
      this.prisma.batchTermsVersion.findFirst({ where: { batchId, status: 'PUBLISHED' }, include: VERSION_INCLUDE }),
      this.prisma.product.findUniqueOrThrow({
        where: { id: batch.productId },
        include: {
          category: { select: { slug: true } },
          organisation: { include: DISCLOSURE_ORG_INCLUDE },
          media: { where: { role: 'PRIMARY', moderationStatus: 'APPROVED' }, orderBy: { displayOrder: 'asc' }, take: 1, include: { asset: true } },
        },
      }),
      this.progress.readProgress(batchId),
      this.prisma.batchUpdate.findMany({ where: { batchId, visibility: 'PUBLIC' }, orderBy: { createdAt: 'desc' }, take: 20 }),
    ]);
    if (!version || product.organisation.status === 'OFFBOARDED') throw notFound('Batch not found.');
    const maxUnits = batch.maxUnits ?? version.maxUnits;
    const progress = await this.publicProgress(batch, version, facts, maxUnits);
    const itemsByTier = new Map(facts.byTier.map((row) => [row.tierId, row.items]));
    const remainingUnits = Math.max(0, maxUnits - facts.committedUnits - facts.reservedUnits);
    const updateAssets = await this.updateImages(updates.flatMap((update) => update.mediaAssetIds));

    return {
      id: batch.id,
      publicCode: batch.publicCode,
      number: batch.number,
      status: batch.status,
      product: this.productCard(product, product.media),
      seller: toSellerDisclosure(product.organisation),
      termsVersionId: version.id,
      termsLabel: `v${version.major}.${version.minor}`,
      termsChecksumSha256: version.checksumSha256 ?? '',
      targetCapitalMinor: minorToNumber(version.targetCapitalMinor),
      opensAt: iso(version.opensAt),
      cutoffAt: iso(version.cutoffAt),
      closeAt: isoOrNull(batch.scheduledCloseAt ?? version.cutoffAt),
      estDispatchFrom: iso(version.estDispatchFrom),
      estDispatchBy: iso(version.estDispatchBy),
      dispatchDeadlineAt: iso(version.dispatchDeadlineAt),
      refundPolicyCode: version.refundPolicyCode as RefundPolicyCode,
      returnPolicyCode: version.returnPolicyCode as ReturnPolicyCode,
      releasePolicy: releasePolicyOf(version),
      tiers: version.tiers.map((tier) => {
        const { variantId: _variantId, ...dto } = toTierDto(tier);
        const tierFull = tier.maxItems !== null && (itemsByTier.get(tier.id) ?? 0) >= tier.maxItems;
        return {
          ...dto,
          soldOut: tierFull || remainingUnits < tier.unitsPerItem,
          // LM unit sale price is declared on the MRP, as on the product page; the tier price is shown beside it.
          unitSalePriceLabel: unitSalePriceLabel(tier.mrpMinor, tier.variant.netQuantityValue, tier.variant.netQuantityUnit, tier.unitsPerItem),
        };
      }),
      zones: version.zones.map((zone) => ({
        code: zone.code,
        label: zone.label,
        deliveryFeeMinor: minorToNumber(zone.deliveryFeeMinor),
        coverageSummary: coverageSummary(zone.rule as ZoneRule),
      })),
      minPriceMinor: minPrice(version.tiers.map((tier) => tier.priceMinor)),
      progress,
      updates: updates.map((update) => ({
        id: update.id,
        batchId: update.batchId,
        title: update.title,
        body: update.body,
        imageUrls: update.mediaAssetIds.map((id) => updateAssets.get(id)).filter((url): url is string => Boolean(url)),
        postedAt: iso(update.createdAt),
      })),
    };
  }

  private async pincodeDirectoryLoaded(): Promise<boolean> {
    return (await this.prisma.pincodeDirectory.findFirst({ select: { pincode: true } })) !== null;
  }

  /** Zone match (first match wins) + delivery fee + delivery window for one PIN code. */
  async serviceability(batchId: string, pincode: string): Promise<ServiceabilityDto> {
    const batch = await this.prisma.batch.findUnique({ where: { id: batchId }, select: { id: true, organisationId: true, publishedAt: true, status: true } });
    if (!batch?.publishedAt || !PUBLIC_BATCH_STATUSES.includes(batch.status)) throw notFound('Batch not found.');
    const [version, directory, profile] = await Promise.all([
      this.prisma.batchTermsVersion.findFirst({ where: { batchId, status: 'PUBLISHED' }, include: { zones: { orderBy: { sortOrder: 'asc' } } } }),
      this.prisma.pincodeDirectory.findUnique({ where: { pincode } }),
      this.prisma.sellerProfile.findUnique({ where: { organisationId: batch.organisationId }, select: { gstMode: true, gstStateCode: true } }),
    ]);
    if (!version) throw notFound('Batch not found.');
    const none = (reason: ServiceabilityDto['reason']): ServiceabilityDto => ({
      pincode,
      serviceable: false,
      zoneCode: null,
      zoneLabel: null,
      deliveryFeeMinor: null,
      estDeliveryFrom: null,
      estDeliveryBy: null,
      reason,
    });
    if (directory && directory.deliveryStatus !== 'DELIVERY') return none('NON_DELIVERY_PINCODE');
    // Same rule as saving an address (money `assertPincode`): once the directory is loaded it is
    // authoritative, so a PIN it lacks is unknown. The prefix fallback only covers an empty directory
    // (fresh local stacks); otherwise checkout would promise delivery and then refuse the address.
    if (!directory && (await this.pincodeDirectoryLoaded())) return none('UNKNOWN_PINCODE');
    const pinState = directory?.stateCode ?? fallbackStateForPin(pincode);
    const zone = version.zones.find((candidate) => zoneMatches(candidate.rule as ZoneRule, pincode, pinState));
    if (!zone) return none(pinState ? 'NO_ZONE_MATCH' : 'UNKNOWN_PINCODE');
    if (profile?.gstMode !== 'REGULAR' && profile?.gstStateCode && pinState && pinState !== profile.gstStateCode) return none('INTRA_STATE_ONLY');
    const snapshotZones = ((version.snapshot ?? {}) as { zones?: Array<{ code?: unknown; estDeliveryDaysMin?: unknown }> }).zones ?? [];
    const minDays = snapshotZones.find((entry) => entry.code === zone.code)?.estDeliveryDaysMin;
    return {
      pincode,
      serviceable: true,
      zoneCode: zone.code,
      zoneLabel: zone.label,
      deliveryFeeMinor: minorToNumber(zone.deliveryFeeMinor),
      estDeliveryFrom: iso(addDays(version.estDispatchFrom, typeof minDays === 'number' ? minDays : 1)),
      estDeliveryBy: iso(addDays(version.estDispatchBy, zone.estTransitDays)),
      reason: null,
    };
  }

  /** `seller_track_record`-style aggregates (Plan 03 G4/G11). Counts only. */
  async trackRecord(orgSlug: string): Promise<SellerTrackRecordDto> {
    const organisation = await this.publicOrganisation(orgSlug);
    const profile = organisation.sellerProfile!;
    const [batches, delivered, fssai] = await Promise.all([
      this.prisma.batch.findMany({
        where: { organisationId: organisation.id, publishedAt: { not: null } },
        select: { fundedAt: true, failedAt: true, deliveredAt: true, dispatchedAt: true, currentTerms: { select: { dispatchDeadlineAt: true } } },
      }),
      this.prisma.preorder.count({ where: { organisationId: organisation.id, status: { in: ['DELIVERED', 'COMPLETED'] } } }),
      this.prisma.complianceLicence.count({ where: { organisationId: organisation.id, licenceType: 'FSSAI', verificationStatus: 'VERIFIED' } }),
    ]);
    const deliveredBatches = batches.filter((batch) => batch.deliveredAt);
    const onTime = deliveredBatches.filter(
      (batch) => batch.dispatchedAt && batch.currentTerms && batch.dispatchedAt <= batch.currentTerms.dispatchDeadlineAt,
    ).length;
    const badges: SellerTrackRecordDto['badges'] = [];
    if (profile.verificationStatus === 'VERIFIED') badges.push('VERIFIED_SELLER');
    if (fssai > 0) badges.push('FSSAI_VERIFIED');
    if (profile.gstMode === 'REGULAR' && profile.gstin && profile.verificationStatus === 'VERIFIED') badges.push('GST_VERIFIED');
    if (deliveredBatches.length > 0 && onTime === deliveredBatches.length) badges.push('ON_TIME_DELIVERY');
    if (organisation.adminTags.includes('founding-maker') || organisation.adminTags.includes('FOUNDING_MAKER')) badges.push('FOUNDING_MAKER');
    return {
      organisationSlug: organisation.slug,
      tier: profile.tier,
      verifiedSince: isoOrNull(profile.verifiedAt),
      batchesFunded: batches.filter((batch) => batch.fundedAt).length,
      batchesFailed: batches.filter((batch) => batch.failedAt).length,
      batchesDelivered: deliveredBatches.length,
      batchesDeliveredOnTime: onTime,
      preordersDelivered: delivered,
      badges,
    };
  }

  // ---------------------------------------------------------------------------------------

  private async publicOrganisation(orgSlug: string): Promise<OrgWithSeller> {
    const organisation = await this.prisma.organisation.findUnique({
      where: { slug: orgSlug.toLowerCase() },
      include: DISCLOSURE_ORG_INCLUDE,
    });
    if (!organisation?.sellerProfile || organisation.status !== 'ACTIVE') throw notFound('Brand not found.');
    if (organisation.sellerProfile.verificationStatus !== 'VERIFIED') {
      const published = await this.prisma.batch.count({ where: { organisationId: organisation.id, publishedAt: { not: null } } });
      if (published === 0) throw notFound('Brand not found.');
    }
    return organisation;
  }

  private async cards(batches: CardBatch[]): Promise<PublicBatchCardDto[]> {
    if (batches.length === 0) return [];
    const totals = await this.progress.readTotals(batches.map((batch) => batch.id));
    const cards: PublicBatchCardDto[] = [];
    for (const batch of batches) {
      const terms = batch.currentTerms;
      if (!terms || terms.status !== 'PUBLISHED') continue;
      const total = totals.get(batch.id) ?? emptyBatchProgressTotals(batch.id);
      const maxUnits = batch.maxUnits ?? terms.maxUnits;
      cards.push({
        id: batch.id,
        publicCode: batch.publicCode,
        number: batch.number,
        status: batch.status,
        product: this.productCard(batch.product, batch.product.media),
        targetCapitalMinor: minorToNumber(terms.targetCapitalMinor),
        cutoffAt: iso(terms.cutoffAt),
        estDispatchBy: iso(terms.estDispatchBy),
        minPriceMinor: minPrice(terms.tiers.map((tier) => tier.priceMinor)),
        progress: await this.publicProgress(batch, terms, total, maxUnits),
        sellerDisplayName: batch.product.organisation.displayName,
        sellerSlug: batch.product.organisation.slug,
        sellerVerified: batch.product.organisation.sellerProfile?.verificationStatus === 'VERIFIED',
      });
    }
    return cards;
  }

  /**
   * D11: `null` until ≥ 10 % of the goal or ≥ 10 buyers; the first crossing stamps
   * `progressPublicAt` and the block is never hidden again.
   */
  private async publicProgress(
    batch: { id: string; progressPublicAt: Date | null },
    terms: { targetCapitalMinor: bigint },
    totals: BatchProgressTotals,
    maxUnits: number,
  ): Promise<PublicBatchProgress | null> {
    const visible = isProgressPublic({
      committedCapitalMinor: totals.committedCapitalMinor,
      targetCapitalMinor: terms.targetCapitalMinor,
      buyerCount: totals.buyerCount,
      progressPublicAt: batch.progressPublicAt,
    });
    if (!visible) return null;
    if (!batch.progressPublicAt) {
      await this.prisma.batch.updateMany({ where: { id: batch.id, progressPublicAt: null }, data: { progressPublicAt: new Date() } });
    }
    const remainingUnits = Math.max(0, maxUnits - totals.committedUnits - totals.reservedUnits);
    return {
      pctBps: fundingProgressBps(totals.committedCapitalMinor, terms.targetCapitalMinor),
      committedCapitalMinor: minorToNumber(totals.committedCapitalMinor),
      buyerCount: totals.buyerCount,
      remainingUnits,
      soldOut: remainingUnits === 0,
    };
  }

  private productCard(
    product: { id: string; slug: string; title: string; brandName: string; shortDescription: string; category: { slug: string } },
    media: MediaWithAsset[],
  ): PublicBatchDto['product'] {
    const primary = media[0];
    return {
      id: product.id,
      slug: product.slug,
      title: product.title,
      brandName: product.brandName,
      shortDescription: product.shortDescription,
      categorySlug: product.category.slug,
      primaryImageUrl: this.primaryImage(media),
      isRender: primary?.isRender ?? false,
    };
  }

  private primaryImage(media: MediaWithAsset[]): string | null {
    const primary = media[0];
    return primary ? this.media.publicUrl(primary.asset, primary.moderationStatus) : null;
  }

  private async updateImages(assetIds: string[]): Promise<Map<string, string>> {
    if (assetIds.length === 0) return new Map();
    const assets = await this.prisma.asset.findMany({ where: { id: { in: assetIds } } });
    const urls = new Map<string, string>();
    for (const asset of assets) {
      const url = asset.moderationStatus === 'REJECTED' ? null : this.media.publicUrl(asset, 'APPROVED');
      if (url) urls.set(asset.id, url);
    }
    return urls;
  }
}

export function toSellerDisclosure(organisation: OrgWithSeller, now: Date = new Date()): SellerDisclosureDto {
  const profile = organisation.sellerProfile;
  const fssai = organisation.complianceLicences.find((licence) => !licence.validUntil || licence.validUntil >= now);
  return {
    organisationSlug: organisation.slug,
    displayName: organisation.displayName,
    legalName: profile?.legalName ?? organisation.displayName,
    gstin: profile?.gstin ?? null,
    registeredAddress: formatAddress(profile?.registeredAddress ?? null),
    supportEmail: profile?.supportEmail ?? '',
    supportPhoneE164: profile?.supportPhoneE164 ?? '',
    grievanceOfficerName: profile?.grievanceName ?? '',
    grievanceEmail: profile?.grievanceEmail ?? '',
    grievanceOfficerDesignation: profile?.grievanceDesignation ?? null,
    grievancePhoneE164: profile?.grievancePhoneE164 ?? null,
    fssaiLicenceNumber: fssai?.number ?? null,
    verified: profile?.verificationStatus === 'VERIFIED',
    tier: profile?.tier ?? 'NEW',
  };
}

function minPrice(prices: bigint[]): number {
  if (prices.length === 0) return 0;
  return minorToNumber(prices.reduce((min, price) => (price < min ? price : min)));
}

function safeUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

export type { VersionWithChildren };

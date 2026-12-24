import { Injectable } from '@nestjs/common';
import type { Batch, OrganisationAddress } from '@hunchlabs/database';

import type { PrismaService, PrismaTx } from '../../../infrastructure/prisma/prisma.service';
import { unitSalePriceLabel } from '../../catalog/catalog.mappers';
import { minorOrNull, minorToNumber } from '../../sellers/shared/values';
import { draftExtras, type VersionWithChildren } from '../batches.mappers';

export const TERMS_SNAPSHOT_SCHEMA = 'batch_terms_snapshot@1';
export const FUNDING_RULE_TEXT =
  'If committed pre-orders reach the batch goal by the cutoff the batch is produced; otherwise every buyer is refunded in full.';

export function formatAddress(address: Pick<OrganisationAddress, 'line1' | 'line2' | 'city' | 'district' | 'stateCode' | 'pincode'> | null): string {
  if (!address) return '';
  return [address.line1, address.line2, address.city, address.district, address.stateCode, address.pincode].filter(Boolean).join(', ');
}

/**
 * Canonical buyer-facing terms (Plan 02 §5.3): the document whose RFC 8785 canonical JSON is
 * hashed into `checksumSha256` at publish. Pure JSON (money as integer paise numbers, dates as
 * ISO strings) so the checksum re-verifies after the jsonb round trip. Contains seller business
 * disclosures only, never buyer data.
 */
@Injectable()
export class TermsSnapshotBuilder {
  async build(
    client: PrismaTx | PrismaService,
    batch: Pick<Batch, 'id' | 'number' | 'publicCode' | 'paymentMode' | 'organisationId' | 'productId'>,
    version: VersionWithChildren,
    options: { acknowledgedNetProceeds: boolean },
  ): Promise<Record<string, unknown>> {
    const [organisation, product, feeBook] = await Promise.all([
      client.organisation.findUniqueOrThrow({
        where: { id: batch.organisationId },
        include: { sellerProfile: { include: { registeredAddress: true } } },
      }),
      client.product.findUniqueOrThrow({ where: { id: batch.productId }, include: { category: { select: { slug: true } } } }),
      client.priceBook.findUnique({ where: { id: version.platformFeeBookId }, select: { code: true, version: true } }),
    ]);
    const profile = organisation.sellerProfile;
    const attributes = (product.complianceAttributes ?? {}) as Record<string, unknown>;
    const extras = draftExtras(version);

    return {
      schema: TERMS_SNAPSHOT_SCHEMA,
      version: { major: version.major, minor: version.minor },
      batch: { id: batch.id, number: batch.number, publicCode: batch.publicCode, paymentMode: batch.paymentMode },
      seller: {
        organisationId: organisation.id,
        slug: organisation.slug,
        displayName: organisation.displayName,
        legalName: profile?.legalName ?? organisation.displayName,
        gstMode: profile?.gstMode ?? null,
        gstin: profile?.gstin ?? null,
        fssaiLicenceNumber: typeof attributes.fssaiLicenceNumber === 'string' ? attributes.fssaiLicenceNumber : null,
        registeredAddress: formatAddress(profile?.registeredAddress ?? null),
        supportEmail: profile?.supportEmail ?? null,
        supportPhone: profile?.supportPhoneE164 ?? null,
        grievanceOfficer: {
          name: profile?.grievanceName ?? null,
          designation: profile?.grievanceDesignation ?? null,
          email: profile?.grievanceEmail ?? null,
          phone: profile?.grievancePhoneE164 ?? null,
        },
      },
      product: {
        id: product.id,
        slug: product.slug,
        title: product.title,
        brandName: product.brandName,
        categorySlug: product.category.slug,
        revision: product.approvedRevision,
        countryOfOrigin: product.countryOfOrigin,
        hsnCode: product.hsnCode,
        gstRateBps: product.gstRateBps,
        manufacturer: { name: product.manufacturerName, address: product.manufacturerAddress },
        packer: product.packerName ? { name: product.packerName, address: product.packerAddress ?? null } : null,
        complianceSchemaId: product.complianceSchemaId,
        complianceSchemaVersion: product.complianceSchemaVersion,
        disclosures: attributes,
      },
      currency: version.currency,
      targetCapitalMinor: minorToNumber(version.targetCapitalMinor),
      moqUnits: version.moqUnits,
      maxUnits: version.maxUnits,
      maxUnitsPerBuyer: version.maxUnitsPerBuyer,
      tiers: version.tiers.map((tier) => ({
        code: tier.code,
        label: tier.label,
        variantId: tier.variantId,
        variantName: tier.variant.name,
        netQuantity: `${tier.variant.netQuantityValue} ${tier.variant.netQuantityUnit}`,
        unitsPerItem: tier.unitsPerItem,
        priceMinor: minorToNumber(tier.priceMinor),
        mrpMinor: minorToNumber(tier.mrpMinor),
        unitSalePriceLabel: unitSalePriceLabel(tier.mrpMinor, tier.variant.netQuantityValue, tier.variant.netQuantityUnit, tier.unitsPerItem),
        maxQtyPerBuyer: tier.maxQtyPerBuyer,
        maxItems: tier.maxItems,
      })),
      zones: version.zones.map((zone) => ({
        code: zone.code,
        label: zone.label,
        rule: zone.rule,
        deliveryFeeMinor: minorToNumber(zone.deliveryFeeMinor),
        estTransitDays: zone.estTransitDays,
        estDeliveryDaysMin: extras.zoneDays?.[zone.code]?.min ?? null,
      })),
      dates: {
        opensAt: version.opensAt.toISOString(),
        cutoffAt: version.cutoffAt.toISOString(),
        estProductionStartAt: version.estProductionStartAt.toISOString(),
        estDispatchFrom: version.estDispatchFrom.toISOString(),
        estDispatchBy: version.estDispatchBy.toISOString(),
        dispatchDeadlineAt: version.dispatchDeadlineAt.toISOString(),
      },
      policies: {
        refundPolicyCode: version.refundPolicyCode,
        returnPolicyCode: version.returnPolicyCode,
        returnWindowDays: version.returnWindowDays,
        fundingRule: FUNDING_RULE_TEXT,
      },
      releasePolicy: {
        advanceBps: version.advanceBps,
        dispatchBps: version.dispatchBps,
        holdbackBps: version.holdbackBps,
        advanceRequiresPo: version.advanceRequiresPo,
        buyerProtectionCapMinor: minorToNumber(version.buyerProtectionCapMinor),
        maxPreorderTotalMinor: minorOrNull(version.maxPreorderTotalMinor),
      },
      platform: {
        feeBook: feeBook ? `${feeBook.code}@${feeBook.version}` : null,
        commissionBps: version.commissionBps,
        buyerTermsDocVersion: version.buyerTermsDocVersion,
      },
      faq: extras.faq ?? [],
      sellerAcknowledgedNetProceedsPreview: options.acknowledgedNetProceeds,
    };
  }
}

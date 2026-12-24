import type { BuyerPreorderDto, BuyerPreorderSummaryDto, PreorderTimelineEntry, ShippingAddressSnapshot } from '@hunchlabs/contracts';
import type { $Enums, Prisma } from '@hunchlabs/database';
import { preorderBuyerCancelBlockers } from '@hunchlabs/domain';

import type { MoneyContext } from '../context.js';
import type { MoneyDb, MoneyTx } from '../db.js';
import { notFound } from '../errors.js';
import { closeAtOf } from '../shared.js';
import { isoOrNull, toNumberMinor } from '../util.js';

const preorderInclude = {
  items: { include: { tier: { select: { label: true } } } },
  batch: {
    include: {
      currentTerms: { select: { estDispatchBy: true, cutoffAt: true } },
      product: { select: { title: true, organisation: { select: { displayName: true } } } },
    },
  },
  termsVersion: { select: { major: true, minor: true, estDispatchBy: true } },
  refunds: { orderBy: { initiatedAt: 'asc' } },
  shipment: true,
  payments: { where: { NOT: { idempotencyKey: { startsWith: 'late:' } } }, orderBy: { createdAt: 'asc' } },
} satisfies Prisma.PreorderInclude;

type PreorderFull = Prisma.PreorderGetPayload<{ include: typeof preorderInclude }>;

const MESSAGES: Partial<Record<$Enums.PreorderStatus, string>> = {
  PENDING_PAYMENT: 'Units reserved while you pay.',
  PAYMENT_FAILED: 'The payment did not go through. You can try again while the reservation lasts.',
  EXPIRED: 'The reservation expired before payment completed.',
  CONFIRMED: 'Payment received. Your pre-order counts toward the batch goal.',
  LOCKED: 'The batch goal was met. Your order is now part of production.',
  SHIPPED: 'Your order has been handed to the courier.',
  DELIVERY_EXCEPTION: 'The courier reported a delivery problem. We will update you.',
  DELIVERED: 'Delivered.',
  COMPLETED: 'Order complete.',
  REFUNDING: 'A full refund has started to your original payment method.',
  REFUNDED: 'Refund completed. Your bank usually credits it within 5–7 working days.',
  PARTIALLY_REFUNDED: 'A partial refund was completed to your original payment method.',
};

function timelineOf(p: PreorderFull): PreorderTimelineEntry[] {
  const entries: PreorderTimelineEntry[] = [{ status: 'PENDING_PAYMENT', at: p.createdAt.toISOString(), message: MESSAGES.PENDING_PAYMENT ?? null }];
  const push = (status: $Enums.PreorderStatus, at: Date | null | undefined) => {
    if (at) entries.push({ status, at: at.toISOString(), message: MESSAGES[status] ?? null });
  };
  push('CONFIRMED', p.confirmedAt);
  push('LOCKED', p.lockedAt);
  push('SHIPPED', p.shipment?.handedOverAt);
  push('DELIVERED', p.shipment?.deliveredAt);
  push('COMPLETED', p.completedAt);
  if (p.status === 'EXPIRED') push('EXPIRED', p.cancelledAt ?? p.reservationExpiresAt ?? p.updatedAt);
  if (p.cancelledAt && ['REFUNDING', 'REFUNDED', 'PARTIALLY_REFUNDED'].includes(p.status)) push('REFUNDING', p.cancelledAt);
  if (p.status === 'REFUNDED' || p.status === 'PARTIALLY_REFUNDED') {
    const last = p.refunds.map((r) => r.processedAt).filter((d): d is Date => Boolean(d)).sort((a, b) => b.getTime() - a.getTime())[0];
    push(p.status, last ?? p.updatedAt);
  }
  return entries.sort((a, b) => a.at.localeCompare(b.at));
}

export function snapshotAddress(value: Prisma.JsonValue): ShippingAddressSnapshot | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.name !== 'string' || typeof v.pincode !== 'string') return null;
  return {
    name: v.name,
    phoneE164: String(v.phoneE164 ?? ''),
    line1: String(v.line1 ?? ''),
    line2: (v.line2 as string | null) ?? null,
    landmark: (v.landmark as string | null) ?? null,
    city: String(v.city ?? ''),
    district: (v.district as string | null) ?? null,
    stateCode: String(v.stateCode ?? '') as ShippingAddressSnapshot['stateCode'],
    pincode: v.pincode as ShippingAddressSnapshot['pincode'],
  };
}

export async function loadPreorderFull(db: MoneyDb | MoneyTx, preorderId: string): Promise<PreorderFull | null> {
  return db.preorder.findUnique({ where: { id: preorderId }, include: preorderInclude });
}

export async function buyerPreorderDto(ctx: MoneyContext, preorderId: string, buyerUserId?: string): Promise<BuyerPreorderDto> {
  const p = await loadPreorderFull(ctx.db, preorderId);
  if (!p || (buyerUserId && p.buyerUserId !== buyerUserId)) throw notFound('Pre-order');
  const now = ctx.now();
  const terms = p.batch.currentTerms;
  const closeAt = terms ? closeAtOf(p.batch, terms) : now;
  const canCancel =
    preorderBuyerCancelBlockers({ preorderStatus: p.status, batchStatus: p.batch.status, now, closeAt }).length === 0;
  const amendment = await ctx.db.batchAmendment.findFirst({
    where: { batchId: p.batchId, type: 'DISPATCH_DELAY', appliedAt: null, buyerResponseDueAt: { gt: now }, responses: { none: { preorderId: p.id } } },
    orderBy: { createdAt: 'desc' },
  });
  const pendingAmendment =
    amendment && amendment.buyerResponseDueAt && amendment.defaultOutcome && ['LOCKED', 'CONFIRMED'].includes(p.status)
      ? { amendmentId: amendment.id, type: amendment.type, dueAt: amendment.buyerResponseDueAt.toISOString(), defaultOutcome: amendment.defaultOutcome }
      : null;
  return {
    id: p.id,
    number: p.number,
    batchId: p.batchId,
    organisationId: p.organisationId,
    termsVersionId: p.termsVersionId,
    status: p.status,
    items: p.items.map((i) => ({
      id: i.id,
      tierId: i.tierId,
      tierLabel: i.tier.label,
      variantId: i.variantId,
      quantity: i.quantity,
      unitsPerItem: i.unitsPerItem,
      unitPriceMinor: toNumberMinor(i.unitPriceMinor),
      lineTotalMinor: toNumberMinor(i.lineTotalMinor),
      hsnCode: i.hsnCode,
      gstRateBps: i.gstRateBps,
    })),
    itemsSubtotalMinor: toNumberMinor(p.itemsSubtotalMinor),
    deliveryFeeMinor: toNumberMinor(p.deliveryFeeMinor),
    totalMinor: toNumberMinor(p.totalMinor),
    units: p.units,
    paidMinor: toNumberMinor(p.paidMinor),
    refundedMinor: toNumberMinor(p.refundedMinor),
    deliveryZoneCode: p.deliveryZoneCode,
    buyerStateCode: p.buyerStateCode as BuyerPreorderDto['buyerStateCode'],
    reservationExpiresAt: isoOrNull(p.reservationExpiresAt),
    confirmedAt: isoOrNull(p.confirmedAt),
    cancelledAt: isoOrNull(p.cancelledAt),
    createdAt: p.createdAt.toISOString(),
    batch: {
      publicCode: p.batch.publicCode,
      number: p.batch.number,
      status: p.batch.status,
      productTitle: p.batch.product.title,
      sellerDisplayName: p.batch.product.organisation.displayName,
      estDispatchBy: (terms?.estDispatchBy ?? p.termsVersion.estDispatchBy).toISOString(),
      cutoffAt: (terms?.cutoffAt ?? closeAt).toISOString(),
    },
    termsLabel: `Batch terms v${p.termsVersion.major}.${p.termsVersion.minor}`,
    termsChecksumSha256: p.termsChecksumSha256,
    shippingAddress: snapshotAddress(p.shippingAddressSnapshot),
    timeline: timelineOf(p),
    canCancel,
    pendingAmendment,
    refunds: p.refunds.map((r) => ({ id: r.id, amountMinor: toNumberMinor(r.amountMinor), status: r.status, arn: r.arn, processedAt: isoOrNull(r.processedAt) })),
    shipment: p.shipment
      ? {
          carrier: p.shipment.carrier,
          awb: p.shipment.awb,
          trackingUrl: p.shipment.trackingUrl && /^https?:\/\//.test(p.shipment.trackingUrl) ? p.shipment.trackingUrl : null,
          status: p.shipment.status,
          deliveredAt: isoOrNull(p.shipment.deliveredAt),
        }
      : null,
  };
}

export async function listBuyerPreorders(
  ctx: MoneyContext,
  buyerUserId: string,
  query: { status?: $Enums.PreorderStatus; limit: number; cursor?: string },
): Promise<{ items: BuyerPreorderSummaryDto[]; nextCursor: string | null }> {
  const rows = await ctx.db.preorder.findMany({
    where: { buyerUserId, ...(query.status ? { status: query.status } : {}) },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    include: { batch: { include: { product: { select: { title: true, organisation: { select: { displayName: true } } } } } } },
  });
  const page = rows.slice(0, query.limit);
  return {
    items: page.map((p) => ({
      id: p.id,
      number: p.number,
      batchId: p.batchId,
      status: p.status,
      totalMinor: toNumberMinor(p.totalMinor),
      createdAt: p.createdAt.toISOString(),
      productTitle: p.batch.product.title,
      sellerDisplayName: p.batch.product.organisation.displayName,
      primaryImageUrl: null,
    })),
    nextCursor: rows.length > query.limit ? (page[page.length - 1]?.id ?? null) : null,
  };
}

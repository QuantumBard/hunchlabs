import { randomUUID } from 'node:crypto';

import type { BulkShipmentsResult, DispatchManifestDto, ManifestZoneSummary, ShipmentDto } from '@hunchlabs/contracts';
import type { $Enums, Prisma } from '@hunchlabs/database';
import { SHIPMENT_TRANSITIONS } from '@hunchlabs/domain';

import { audit, type MoneyActor, systemActor } from '../audit.js';
import { buyerPreorderDto, snapshotAddress } from '../checkout/views.js';
import type { MoneyContext } from '../context.js';
import { inTx, lockRow, type MoneyTx } from '../db.js';
import { conflict, notFound, semantic } from '../errors.js';
import { appendOutbox } from '../outbox.js';
import { scheduleSystemPayout } from '../payouts/service.js';
import { refundPreorderInTx } from '../refunds/service.js';
import { lockBatch, transitionBatch, transitionPreorder, transitionShipment } from '../shared.js';
import { addDays, isoOrNull, maskName } from '../util.js';

const TERMINAL_SHIPMENT: $Enums.ShipmentStatus[] = ['DELIVERED', 'RTO_DELIVERED', 'LOST', 'DAMAGED'];
const NOT_YET_HANDED: $Enums.ShipmentStatus[] = ['PENDING', 'LABEL_CREATED'];
const GONE_PREORDER: $Enums.PreorderStatus[] = ['REFUNDING', 'REFUNDED', 'PARTIALLY_REFUNDED'];
const OPEN_GRIEVANCE: $Enums.GrievanceStatus[] = ['OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'AWAITING_BUYER', 'ESCALATED'];

async function zoneSummaryFor(tx: MoneyTx, batchId: string): Promise<ManifestZoneSummary[]> {
  const preorders = await tx.preorder.findMany({
    where: { batchId, status: { in: ['LOCKED', 'SHIPPED', 'DELIVERY_EXCEPTION', 'DELIVERED', 'COMPLETED'] }, riskStatus: 'CLEAR' },
    select: { deliveryZoneCode: true, units: true, items: { select: { quantity: true, tier: { select: { code: true } }, variant: { select: { shippingWeightGrams: true } } } } },
  });
  const zones = new Map<string, ManifestZoneSummary>();
  for (const p of preorders) {
    const zone = zones.get(p.deliveryZoneCode) ?? { zoneCode: p.deliveryZoneCode, orders: 0, itemsByTier: {}, baseUnits: 0, weightGrams: 0 };
    zone.orders += 1;
    zone.baseUnits += p.units;
    for (const item of p.items) {
      zone.itemsByTier[item.tier.code] = (zone.itemsByTier[item.tier.code] ?? 0) + item.quantity;
      zone.weightGrams += item.quantity * item.variant.shippingWeightGrams;
    }
    zones.set(p.deliveryZoneCode, zone);
  }
  return [...zones.values()].sort((a, b) => a.zoneCode.localeCompare(b.zoneCode));
}

export async function manifestDto(db: MoneyContext['db'] | MoneyTx, manifestId: string): Promise<DispatchManifestDto> {
  const manifest = await db.dispatchManifest.findUnique({ where: { id: manifestId } });
  if (!manifest) throw notFound('Manifest');
  const shipments = await db.shipment.findMany({ where: { manifestId }, select: { status: true, preorder: { select: { status: true } } } });
  const live = shipments.filter((s) => !GONE_PREORDER.includes(s.preorder.status));
  const summary = Array.isArray(manifest.zoneSummary) ? (manifest.zoneSummary as unknown as ManifestZoneSummary[]) : [];
  return {
    id: manifest.id,
    batchId: manifest.batchId,
    status: manifest.status,
    zoneSummary: summary,
    totalOrders: manifest.status === 'DRAFT' ? summary.reduce((acc, z) => acc + z.orders, 0) : live.length,
    shippedOrders: live.filter((s) => !NOT_YET_HANDED.includes(s.status)).length,
    deliveredOrders: live.filter((s) => s.status === 'DELIVERED').length,
    lockedAt: isoOrNull(manifest.lockedAt),
    createdAt: manifest.createdAt.toISOString(),
  };
}

/** `POST /batches/:batchId/manifest` (`dispatch:manage`): DRAFT manifest with zone packing breakdown, from IN_PRODUCTION. */
export async function buildManifest(ctx: MoneyContext, actor: MoneyActor, organisationId: string, batchId: string): Promise<DispatchManifestDto> {
  const id = await inTx(ctx.db, async (tx) => {
    const batch = await lockBatch(tx, batchId);
    if (batch.organisationId !== organisationId) throw notFound('Batch');
    if (batch.status !== 'IN_PRODUCTION' && batch.status !== 'FUNDED') throw conflict('A manifest is built once production has started.', { status: batch.status });
    const summary = await zoneSummaryFor(tx, batchId);
    const existing = await tx.dispatchManifest.findUnique({ where: { batchId } });
    if (existing && existing.status !== 'DRAFT') return existing.id;
    const manifest = existing
      ? await tx.dispatchManifest.update({ where: { id: existing.id }, data: { zoneSummary: summary as unknown as Prisma.InputJsonValue } })
      : await tx.dispatchManifest.create({ data: { batchId, organisationId, status: 'DRAFT', zoneSummary: summary as unknown as Prisma.InputJsonValue } });
    await audit(tx, actor, { organisationId, action: 'manifest.built', resourceType: 'DispatchManifest', resourceId: manifest.id, metadata: { orders: summary.reduce((a, z) => a + z.orders, 0) } });
    return manifest.id;
  });
  return manifestDto(ctx.db, id);
}

/** `POST /manifests/:id/lock` 🔑: freezes the order set (one PENDING shipment per counted pre-order). */
export async function lockManifest(ctx: MoneyContext, actor: MoneyActor, organisationId: string, manifestId: string): Promise<DispatchManifestDto> {
  const now = ctx.now();
  await inTx(ctx.db, async (tx) => {
    const head = await tx.dispatchManifest.findUnique({ where: { id: manifestId } });
    if (!head || head.organisationId !== organisationId) throw notFound('Manifest');
    const batch = await lockBatch(tx, head.batchId);
    if (batch.status !== 'IN_PRODUCTION') throw conflict('Lock the manifest once production has started.', { status: batch.status });
    await lockRow(tx, 'dispatch_manifests', manifestId);
    const manifest = await tx.dispatchManifest.findUniqueOrThrow({ where: { id: manifestId } });
    if (manifest.status !== 'DRAFT') throw conflict('The manifest is already locked.');
    const preorders = await tx.preorder.findMany({ where: { batchId: batch.id, status: 'LOCKED', riskStatus: 'CLEAR' }, select: { id: true } });
    if (preorders.length === 0) throw conflict('There are no orders to dispatch.');
    const summary = await zoneSummaryFor(tx, batch.id);
    await tx.dispatchManifest.update({ where: { id: manifestId }, data: { status: 'LOCKED', lockedAt: now, lockedById: actor.userId, zoneSummary: summary as unknown as Prisma.InputJsonValue } });
    for (const p of preorders) {
      await tx.shipment.upsert({ where: { preorderId: p.id }, create: { manifestId, preorderId: p.id, organisationId, carrier: 'UNASSIGNED', status: 'PENDING' }, update: {} });
    }
    await audit(tx, actor, { organisationId, action: 'manifest.locked', resourceType: 'DispatchManifest', resourceId: manifestId, metadata: { orders: preorders.length } });
  });
  return manifestDto(ctx.db, manifestId);
}

export async function manifestForBatch(ctx: MoneyContext, organisationId: string, batchId: string): Promise<DispatchManifestDto> {
  const manifest = await ctx.db.dispatchManifest.findUnique({ where: { batchId } });
  if (!manifest || manifest.organisationId !== organisationId) throw notFound('Manifest');
  return manifestDto(ctx.db, manifest.id);
}

// ---------------------------------------------------------------- export (CSV, signed short-lived link)

export const MANIFEST_EXPORT_TTL_SECONDS = 15 * 60;

/**
 * `GET /manifests/:id/export?format=csv` ⬆: returns a short-lived signed download link (the CSV
 * is rendered on download, nothing is stored). PII is only included for callers allowed to
 * unmask (step-up + `preorder:read_pii`), after lock; every export is audited.
 */
export async function requestManifestExport(
  ctx: MoneyContext,
  actor: MoneyActor,
  organisationId: string,
  manifestId: string,
  input: { format: 'csv' | 'pdf'; includePii: boolean; downloadBaseUrl: string },
): Promise<{ exportId: string; status: 'READY' | 'QUEUED' | 'FAILED'; downloadUrl: string | null; expiresAt: string | null }> {
  if (input.format !== 'csv') throw semantic('PDF manifests are not available yet; export CSV.');
  const manifest = await ctx.db.dispatchManifest.findUnique({ where: { id: manifestId } });
  if (!manifest || manifest.organisationId !== organisationId) throw notFound('Manifest');
  if (input.includePii && manifest.status === 'DRAFT') throw conflict('Lock the manifest before exporting addresses.');
  const exportId = randomUUID();
  const { token, expiresAt } = ctx.downloadTokens.issue({ m: manifestId, o: organisationId, p: input.includePii ? 1 : 0, e: exportId, a: actor.userId ?? 'system' }, MANIFEST_EXPORT_TTL_SECONDS, ctx.now());
  await inTx(ctx.db, (tx) =>
    audit(tx, actor, {
      organisationId,
      action: input.includePii ? 'manifest.exported_pii' : 'manifest.exported',
      resourceType: 'DispatchManifest',
      resourceId: manifestId,
      metadata: { exportId, format: input.format, includePii: input.includePii, expiresAt: expiresAt.toISOString() },
    }),
  );
  return { exportId, status: 'READY', downloadUrl: `${input.downloadBaseUrl.replace(/\/+$/, '')}/${encodeURIComponent(token)}`, expiresAt: expiresAt.toISOString() };
}

const csvCell = (value: string | number | null | undefined): string => {
  const text = value === null || value === undefined ? '' : String(value);
  // Neutralise spreadsheet formulas and quote everything (RFC 4180).
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

export async function renderManifestCsv(ctx: MoneyContext, token: string): Promise<{ filename: string; csv: string }> {
  const claims = ctx.downloadTokens.verify(token, ctx.now());
  if (!claims) throw notFound('Export');
  const manifestId = String(claims.m);
  const includePii = claims.p === 1;
  const manifest = await ctx.db.dispatchManifest.findUnique({ where: { id: manifestId }, include: { batch: { select: { publicCode: true, number: true } } } });
  if (!manifest || manifest.organisationId !== claims.o) throw notFound('Export');
  const preorders = await ctx.db.preorder.findMany({
    where: { batchId: manifest.batchId, status: { in: ['LOCKED', 'SHIPPED', 'DELIVERY_EXCEPTION', 'DELIVERED', 'COMPLETED'] }, riskStatus: 'CLEAR' },
    orderBy: [{ deliveryZoneCode: 'asc' }, { number: 'asc' }],
    include: { items: { include: { tier: { select: { code: true } } } }, shipment: true },
  });
  const header = ['preorderNumber', 'zone', 'items', 'units', 'name', 'phone', 'line1', 'line2', 'landmark', 'city', 'district', 'state', 'pincode', 'carrier', 'awb', 'status'];
  const rows = preorders.map((p) => {
    const address = snapshotAddress(p.shippingAddressSnapshot);
    const items = p.items.map((i) => `${i.tier.code}x${i.quantity}`).join(' ');
    const pii = includePii && address;
    return [
      p.number,
      p.deliveryZoneCode,
      items,
      p.units,
      pii ? address.name : maskName(address?.name),
      pii ? address.phoneE164 : '',
      pii ? address.line1 : '',
      pii ? address.line2 : '',
      pii ? address.landmark : '',
      address?.city ?? '',
      pii ? address.district : '',
      address?.stateCode ?? '',
      pii ? address.pincode : (address?.pincode.slice(0, 3) ?? ''),
      p.shipment?.carrier === 'UNASSIGNED' ? '' : (p.shipment?.carrier ?? ''),
      p.shipment?.awb ?? '',
      p.shipment?.status ?? 'PENDING',
    ].map(csvCell);
  });
  await inTx(ctx.db, (tx) =>
    audit(tx, { userId: claims.a && claims.a !== 'system' ? String(claims.a) : null, type: 'USER', requestId: `export:${String(claims.e)}` }, {
      organisationId: manifest.organisationId,
      action: 'manifest.export_downloaded',
      resourceType: 'DispatchManifest',
      resourceId: manifestId,
      metadata: { exportId: String(claims.e), includePii, rows: rows.length },
    }),
  );
  const csv = [header.map(csvCell).join(','), ...rows.map((r) => r.join(','))].join('\r\n') + '\r\n';
  return { filename: `manifest-${manifest.batch.publicCode}-${manifest.batch.number}${includePii ? '' : '-masked'}.csv`, csv };
}

// ---------------------------------------------------------------- shipments

export function shipmentDto(s: Prisma.ShipmentGetPayload<{ include: { preorder: { select: { number: true } } } }>): ShipmentDto {
  return {
    id: s.id,
    manifestId: s.manifestId,
    preorderId: s.preorderId,
    preorderNumber: s.preorder.number,
    carrier: s.carrier,
    awb: s.awb,
    trackingUrl: s.trackingUrl,
    aggregator: s.aggregator,
    status: s.status,
    handedOverAt: isoOrNull(s.handedOverAt),
    deliveredAt: isoOrNull(s.deliveredAt),
    podAssetId: s.podAssetId,
  };
}

/** Effects of a shipment reaching HANDED_OVER: pre-order SHIPPED, first handover starts dispatch and schedules Tranche B. */
async function onHandedOver(ctx: MoneyContext, tx: MoneyTx, shipmentId: string, now: Date): Promise<void> {
  const shipment = await tx.shipment.findUniqueOrThrow({ where: { id: shipmentId }, include: { preorder: true, manifest: true } });
  const batch = await lockBatch(tx, shipment.preorder.batchId);
  const preorder = shipment.preorder;
  if (preorder.status === 'LOCKED') {
    await transitionPreorder(tx, preorder, 'SHIPPED');
    await appendOutbox(tx, { eventType: 'preorder.shipped', aggregateId: preorder.id, payload: { preorderId: preorder.id, carrier: shipment.carrier.slice(0, 60) } });
  } else if (preorder.status === 'DELIVERY_EXCEPTION') {
    await transitionPreorder(tx, preorder, 'SHIPPED');
  }
  if (shipment.manifest.status === 'LOCKED') await tx.dispatchManifest.update({ where: { id: shipment.manifestId }, data: { status: 'IN_PROGRESS' } });
  if (batch.status === 'IN_PRODUCTION') {
    await transitionBatch(tx, batch, 'DISPATCHING', { dispatchStartedAt: now });
    await appendOutbox(tx, { eventType: 'batch.dispatch_started', aggregateId: batch.id, payload: { batchId: batch.id } });
    await scheduleSystemPayout(ctx, tx, batch.id, 'DISPATCH_RELEASE');
  }
  if (batch.status === 'DISPATCHING') {
    const pending = await tx.shipment.count({ where: { manifestId: shipment.manifestId, status: { in: NOT_YET_HANDED }, preorder: { status: { notIn: GONE_PREORDER } } } });
    if (pending === 0) {
      await transitionBatch(tx, batch, 'DISPATCHED', { dispatchedAt: now });
      await appendOutbox(tx, { eventType: 'batch.dispatched', aggregateId: batch.id, payload: { batchId: batch.id } });
    }
  }
}

async function recordShipmentEvent(tx: MoneyTx, shipmentId: string, status: $Enums.ShipmentStatus, source: string, at: Date): Promise<void> {
  await tx.shipmentEvent.create({ data: { shipmentId, status, rawStatus: status, occurredAt: at, source } });
}

async function onDelivered(tx: MoneyTx, shipmentId: string): Promise<void> {
  const shipment = await tx.shipment.findUniqueOrThrow({ where: { id: shipmentId }, include: { preorder: true } });
  if (shipment.preorder.status === 'SHIPPED') {
    await transitionPreorder(tx, shipment.preorder, 'DELIVERED');
    await appendOutbox(tx, { eventType: 'preorder.delivered', aggregateId: shipment.preorderId, payload: { preorderId: shipment.preorderId, carrier: shipment.carrier.slice(0, 60) } });
  }
}

async function onDeliveryException(tx: MoneyTx, shipmentId: string, status: $Enums.ShipmentStatus, now: Date): Promise<void> {
  const shipment = await tx.shipment.findUniqueOrThrow({ where: { id: shipmentId }, include: { preorder: true } });
  const preorder = shipment.preorder;
  if (preorder.status === 'SHIPPED') await transitionPreorder(tx, preorder, 'DELIVERY_EXCEPTION');
  if (preorder.status === 'DELIVERY_EXCEPTION') {
    await refundPreorderInTx(tx, preorder, {
      reason: status === 'RTO_DELIVERED' ? 'RTO' : 'DELIVERY_EXCEPTION',
      initiatedBy: 'SYSTEM',
      now,
      cancelReason: `Shipment ${status.toLowerCase()}`,
      leavesBatch: false,
    });
  }
}

const EXCEPTION_SHIPMENT: $Enums.ShipmentStatus[] = ['LOST', 'DAMAGED', 'RTO_IN_TRANSIT', 'RTO_DELIVERED', 'DELIVERY_FAILED'];

/** Shortest legal shipment path; exception states are only entered when they are the target. */
export function shipmentPath(from: $Enums.ShipmentStatus, to: $Enums.ShipmentStatus): $Enums.ShipmentStatus[] | null {
  if (from === to) return [];
  const prev = new Map<$Enums.ShipmentStatus, $Enums.ShipmentStatus>();
  const queue: $Enums.ShipmentStatus[] = [from];
  const seen = new Set<$Enums.ShipmentStatus>([from]);
  while (queue.length > 0) {
    const state = queue.shift() as $Enums.ShipmentStatus;
    for (const next of SHIPMENT_TRANSITIONS[state]) {
      if (seen.has(next) || (EXCEPTION_SHIPMENT.includes(next) && next !== to) || (next === 'LABEL_CREATED' && to !== 'LABEL_CREATED')) continue;
      seen.add(next);
      prev.set(next, state);
      if (next === to) {
        const path: $Enums.ShipmentStatus[] = [to];
        let cursor = state;
        while (cursor !== from) {
          path.unshift(cursor);
          cursor = prev.get(cursor) as $Enums.ShipmentStatus;
        }
        return path;
      }
      queue.push(next);
    }
  }
  return null;
}

/** Applies one status change with its side effects. Caller validated the actor and the shipment. */
async function applyShipmentStatus(ctx: MoneyContext, tx: MoneyTx, shipment: { id: string; status: $Enums.ShipmentStatus }, to: $Enums.ShipmentStatus, data: Prisma.ShipmentUncheckedUpdateManyInput, source: string, now: Date): Promise<void> {
  if (shipment.status === to || (to === 'HANDED_OVER' && !NOT_YET_HANDED.includes(shipment.status))) {
    // Corrections (carrier, AWB, tracking) after handover never move the state backwards.
    await tx.shipment.update({ where: { id: shipment.id }, data: data as Prisma.ShipmentUncheckedUpdateInput });
    return;
  }
  const path = shipmentPath(shipment.status, to);
  if (!path) throw conflict(`A shipment cannot move from ${shipment.status} to ${to}.`);
  for (const step of path) {
    const stepData: Prisma.ShipmentUncheckedUpdateManyInput =
      step === to ? data : step === 'HANDED_OVER' ? { handedOverAt: (data.handedOverAt as Date | undefined) ?? now, ...(data.carrier ? { carrier: data.carrier } : {}), ...(data.awb ? { awb: data.awb } : {}) } : {};
    await transitionShipment(tx, shipment, step, stepData);
    await recordShipmentEvent(tx, shipment.id, step, source, step === 'DELIVERED' ? ((data.deliveredAt as Date | undefined) ?? now) : now);
    if (step === 'HANDED_OVER') await onHandedOver(ctx, tx, shipment.id, now);
    if (step === 'DELIVERED') await onDelivered(tx, shipment.id);
    if (step === 'RTO_DELIVERED' || step === 'LOST' || step === 'DAMAGED') await onDeliveryException(tx, shipment.id, step, now);
  }
}

/** `POST /manifests/:id/shipments:bulk`: AWB upload (preorderNumber, carrier, awb, handedOverAt). Row-level errors, no partial row writes. */
export async function bulkUpdateShipments(
  ctx: MoneyContext,
  actor: MoneyActor,
  organisationId: string,
  manifestId: string,
  rows: Array<{ preorderNumber: string; carrier: string; awb: string; handedOverAt: Date; trackingUrl?: string }>,
): Promise<BulkShipmentsResult> {
  const manifest = await ctx.db.dispatchManifest.findUnique({ where: { id: manifestId } });
  if (!manifest || manifest.organisationId !== organisationId) throw notFound('Manifest');
  if (manifest.status === 'DRAFT') throw conflict('Lock the manifest before uploading AWBs.');
  const now = ctx.now();
  const rejected: BulkShipmentsResult['rejected'] = [];
  let accepted = 0;
  for (const [index, row] of rows.entries()) {
    try {
      if (row.handedOverAt.getTime() > now.getTime() + 10 * 60_000) throw semantic('handedOverAt is in the future');
      await inTx(ctx.db, async (tx) => {
        const shipment = await tx.shipment.findFirst({ where: { manifestId, preorder: { number: row.preorderNumber } } });
        if (!shipment) throw notFound('Pre-order in this manifest');
        await lockRow(tx, 'batches', manifest.batchId);
        const clash = await tx.shipment.findFirst({ where: { carrier: row.carrier, awb: row.awb, id: { not: shipment.id } }, select: { id: true } });
        if (clash) throw conflict('This AWB is already used by another shipment.');
        await applyShipmentStatus(ctx, tx, shipment, 'HANDED_OVER', { carrier: row.carrier, awb: row.awb, trackingUrl: row.trackingUrl ?? null, handedOverAt: row.handedOverAt }, 'SELLER', now);
      });
      accepted += 1;
    } catch (error) {
      rejected.push({ row: index + 1, preorderNumber: row.preorderNumber, error: (error as Error).message.slice(0, 200) });
    }
  }
  await inTx(ctx.db, (tx) => audit(tx, actor, { organisationId, action: 'manifest.shipments_uploaded', resourceType: 'DispatchManifest', resourceId: manifestId, metadata: { accepted, rejected: rejected.length } }));
  return { accepted, rejected };
}

export interface ShipmentPatch {
  status?: $Enums.ShipmentStatus;
  carrier?: string;
  awb?: string;
  trackingUrl?: string | null;
  handedOverAt?: Date;
  deliveredAt?: Date;
  podAssetId?: string;
}

/** `PATCH /shipments/:id` (seller `dispatch:manage`; admin may set RTO/LOST/DAMAGED). */
export async function updateShipment(ctx: MoneyContext, actor: MoneyActor, organisationId: string | null, shipmentId: string, patch: ShipmentPatch, source: 'SELLER' | 'ADMIN' = 'SELLER'): Promise<ShipmentDto> {
  const now = ctx.now();
  await inTx(ctx.db, async (tx) => {
    const shipment = await tx.shipment.findUnique({ where: { id: shipmentId }, include: { manifest: true } });
    if (!shipment || (organisationId && shipment.organisationId !== organisationId)) throw notFound('Shipment');
    await lockRow(tx, 'batches', shipment.manifest.batchId);
    const data: Prisma.ShipmentUncheckedUpdateManyInput = {
      ...(patch.carrier ? { carrier: patch.carrier } : {}),
      ...(patch.awb ? { awb: patch.awb } : {}),
      ...(patch.trackingUrl !== undefined ? { trackingUrl: patch.trackingUrl } : {}),
      ...(patch.handedOverAt ? { handedOverAt: patch.handedOverAt } : {}),
      ...(patch.deliveredAt ? { deliveredAt: patch.deliveredAt } : {}),
      ...(patch.podAssetId ? { podAssetId: patch.podAssetId } : {}),
    };
    if (patch.status) {
      if (patch.status === 'HANDED_OVER' && !(patch.awb ?? shipment.awb)) throw semantic('An AWB is required to hand over a shipment.');
      if (patch.status === 'DELIVERED' && !data.deliveredAt) data.deliveredAt = now;
      await applyShipmentStatus(ctx, tx, shipment, patch.status, data, source, now);
    } else if (Object.keys(data).length > 0) {
      await tx.shipment.update({ where: { id: shipmentId }, data: data as Prisma.ShipmentUncheckedUpdateInput });
    }
    await audit(tx, actor, { organisationId: shipment.organisationId, action: 'shipment.updated', resourceType: 'Shipment', resourceId: shipmentId, metadata: { status: patch.status ?? null } });
  });
  const fresh = await ctx.db.shipment.findUniqueOrThrow({ where: { id: shipmentId }, include: { preorder: { select: { number: true } } } });
  return shipmentDto(fresh);
}

/** `POST /me/preorders/:id/confirm-delivery`: the buyer confirms receipt. */
export async function confirmDeliveryByBuyer(ctx: MoneyContext, actor: MoneyActor & { userId: string }, preorderId: string, input: { receivedInGoodCondition: boolean }) {
  const now = ctx.now();
  await inTx(ctx.db, async (tx) => {
    const preorder = await tx.preorder.findFirst({ where: { id: preorderId, buyerUserId: actor.userId }, include: { shipment: true } });
    if (!preorder) throw notFound('Pre-order');
    // Already delivered (courier POD or the seller): the buyer's confirmation is recorded once, idempotently.
    if (preorder.status === 'DELIVERED' || preorder.status === 'COMPLETED') {
      const confirmed = await tx.auditLog.findFirst({ where: { resourceType: 'Preorder', resourceId: preorderId, action: 'preorder.delivery_confirmed' } });
      if (!confirmed) {
        await audit(tx, actor, { organisationId: preorder.organisationId, action: 'preorder.delivery_confirmed', resourceType: 'Preorder', resourceId: preorderId, metadata: { receivedInGoodCondition: input.receivedInGoodCondition } });
      }
      return;
    }
    if (!preorder.shipment || preorder.status !== 'SHIPPED') throw conflict('Only shipped orders can be confirmed as delivered.', { status: preorder.status });
    await lockRow(tx, 'batches', preorder.batchId);
    if (preorder.shipment.status !== 'DELIVERED') {
      await applyShipmentStatus(ctx, tx, preorder.shipment, 'DELIVERED', { deliveredAt: now }, 'BUYER', now);
    } else {
      await onDelivered(tx, preorder.shipment.id);
    }
    await audit(tx, actor, { organisationId: preorder.organisationId, action: 'preorder.delivery_confirmed', resourceType: 'Preorder', resourceId: preorderId, metadata: { receivedInGoodCondition: input.receivedInGoodCondition } });
  });
  return buyerPreorderDto(ctx, preorderId, actor.userId);
}

/** Deemed delivery (§7): in-flight shipments older than DEEMED_DELIVERY_DAYS since handover. */
export async function sweepDeemedDeliveries(ctx: MoneyContext): Promise<number> {
  const now = ctx.now();
  const due = await ctx.db.shipment.findMany({
    where: { status: { in: ['HANDED_OVER', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'] }, handedOverAt: { lte: addDays(now, -ctx.config.deemedDeliveryDays) } },
    select: { id: true, manifest: { select: { batchId: true } } },
    take: 500,
  });
  for (const row of due) {
    await inTx(ctx.db, async (tx) => {
      await lockRow(tx, 'batches', row.manifest.batchId);
      const shipment = await tx.shipment.findUniqueOrThrow({ where: { id: row.id } });
      if (!['HANDED_OVER', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'].includes(shipment.status)) return;
      await applyShipmentStatus(ctx, tx, shipment, 'DELIVERED', { deliveredAt: now }, 'SYSTEM', now);
    });
  }
  return due.length;
}

/**
 * After the return window: DELIVERED pre-orders without an open grievance complete; a DISPATCHED
 * batch whose shipments are all terminal becomes DELIVERED and its holdback (Tranche C) is
 * scheduled for approval — or the batch settles directly when nothing is held.
 */
export async function sweepDeliveryCompletion(ctx: MoneyContext): Promise<{ completed: number; batchesDelivered: number }> {
  const now = ctx.now();
  let completed = 0;
  const delivered = await ctx.db.preorder.findMany({
    where: { status: 'DELIVERED', shipment: { deliveredAt: { not: null } } },
    include: { shipment: true, termsVersion: { select: { returnWindowDays: true } } },
    take: 500,
  });
  for (const p of delivered) {
    const windowEnds = addDays(p.shipment?.deliveredAt ?? now, p.termsVersion.returnWindowDays);
    if (windowEnds.getTime() > now.getTime()) continue;
    const open = await ctx.db.grievance.count({ where: { preorderId: p.id, status: { in: OPEN_GRIEVANCE } } });
    if (open > 0) continue;
    await inTx(ctx.db, async (tx) => {
      await lockRow(tx, 'preorders', p.id);
      const fresh = await tx.preorder.findUniqueOrThrow({ where: { id: p.id } });
      if (fresh.status !== 'DELIVERED') return;
      await transitionPreorder(tx, fresh, 'COMPLETED', { completedAt: now });
      await appendOutbox(tx, { eventType: 'preorder.completed', aggregateId: p.id, payload: { preorderId: p.id, carrier: (p.shipment?.carrier ?? 'UNKNOWN').slice(0, 60) } });
    });
    completed += 1;
  }

  let batchesDelivered = 0;
  const batches = await ctx.db.batch.findMany({ where: { status: 'DISPATCHED' }, select: { id: true } });
  for (const b of batches) {
    const done = await inTx(ctx.db, async (tx) => {
      const batch = await lockBatch(tx, b.id);
      const shipments = await tx.shipment.findMany({ where: { manifest: { batchId: b.id } }, include: { preorder: { select: { status: true } } } });
      const live = shipments.filter((s) => !GONE_PREORDER.includes(s.preorder.status));
      if (live.some((s) => !TERMINAL_SHIPMENT.includes(s.status))) return false;
      const lastDelivery = live.map((s) => s.deliveredAt?.getTime() ?? s.updatedAt.getTime()).reduce((a, c) => Math.max(a, c), 0);
      if (addDays(new Date(lastDelivery), batch.currentTerms.returnWindowDays).getTime() > now.getTime()) return false;
      const open = await tx.grievance.count({ where: { batchId: b.id, status: { in: OPEN_GRIEVANCE } } });
      if (open > 0) return false;
      if (live.some((s) => s.preorder.status === 'DELIVERED')) return false; // completion first (no open grievances, window over)
      await transitionBatch(tx, batch, 'DELIVERED', { deliveredAt: now });
      await appendOutbox(tx, { eventType: 'batch.delivered', aggregateId: b.id, payload: { batchId: b.id } });
      await tx.dispatchManifest.updateMany({ where: { batchId: b.id, status: 'IN_PROGRESS' }, data: { status: 'COMPLETED' } });
      const payoutId = await scheduleSystemPayout(ctx, tx, b.id, 'HOLDBACK_RELEASE');
      if (!payoutId) {
        await transitionBatch(tx, batch, 'SETTLED', { settledAt: now });
        await appendOutbox(tx, { eventType: 'batch.settled', aggregateId: b.id, payload: { batchId: b.id } });
      }
      return true;
    });
    if (done) batchesDelivered += 1;
  }
  return { completed, batchesDelivered };
}

// ---------------------------------------------------------------- dispatch delays (§5.6)
// Proposed through catalog's `POST /batches/:id/amendments` (a new terms version; the amendment
// stays `appliedAt: null` until the response window closes). Money owns the buyer side.

/** `POST /me/preorders/:id/amendment-response`: CONTINUE or REFUND (full refund, no fee) before the due date. */
export async function respondToAmendment(ctx: MoneyContext, actor: MoneyActor & { userId: string }, preorderId: string, input: { amendmentId: string; outcome: $Enums.AmendmentOutcome }) {
  const now = ctx.now();
  const head = await ctx.db.preorder.findFirst({ where: { id: preorderId, buyerUserId: actor.userId }, select: { batchId: true } });
  if (!head) throw notFound('Pre-order');
  await inTx(ctx.db, async (tx) => {
    await lockBatch(tx, head.batchId);
    await lockRow(tx, 'preorders', preorderId);
    const preorder = await tx.preorder.findUniqueOrThrow({ where: { id: preorderId } });
    const amendment = await tx.batchAmendment.findUnique({ where: { id: input.amendmentId } });
    if (!amendment || amendment.batchId !== preorder.batchId || amendment.type !== 'DISPATCH_DELAY') throw notFound('Amendment');
    if (amendment.appliedAt || !amendment.buyerResponseDueAt || amendment.buyerResponseDueAt.getTime() <= now.getTime()) throw conflict('The response window has closed.');
    if (!['CONFIRMED', 'LOCKED'].includes(preorder.status)) throw conflict('This pre-order is no longer affected.', { status: preorder.status });
    const existing = await tx.batchAmendmentResponse.findUnique({ where: { amendmentId_preorderId: { amendmentId: amendment.id, preorderId } } });
    if (existing) throw conflict('You already responded to this change.');
    await tx.batchAmendmentResponse.create({ data: { amendmentId: amendment.id, preorderId, buyerUserId: actor.userId, outcome: input.outcome, isDefault: false, respondedAt: now } });
    if (input.outcome === 'REFUND') {
      await refundPreorderInTx(tx, preorder, { reason: 'DELAY_OPT_OUT', initiatedBy: 'BUYER', now, cancelReason: 'Opted out after a dispatch delay' });
    }
    await audit(tx, actor, { organisationId: preorder.organisationId, action: 'preorder.amendment_response', resourceType: 'Preorder', resourceId: preorderId, metadata: { amendmentId: amendment.id, outcome: input.outcome } });
  });
  return buyerPreorderDto(ctx, preorderId, actor.userId);
}

/** After the response window: the default outcome applies to everyone who did not answer. */
export async function applyAmendmentDefaults(ctx: MoneyContext): Promise<number> {
  const now = ctx.now();
  const due = await ctx.db.batchAmendment.findMany({ where: { type: 'DISPATCH_DELAY', appliedAt: null, buyerResponseDueAt: { lte: now } }, select: { id: true, batchId: true } });
  for (const row of due) {
    await inTx(ctx.db, async (tx) => {
      const batch = await lockBatch(tx, row.batchId);
      const amendment = await tx.batchAmendment.findUniqueOrThrow({ where: { id: row.id } });
      if (amendment.appliedAt) return;
      const outcome = amendment.defaultOutcome ?? 'REFUND';
      const silent = await tx.preorder.findMany({ where: { batchId: row.batchId, status: { in: ['CONFIRMED', 'LOCKED'] }, amendmentResponses: { none: { amendmentId: row.id } } } });
      for (const preorder of silent) {
        await tx.batchAmendmentResponse.create({ data: { amendmentId: row.id, preorderId: preorder.id, buyerUserId: preorder.buyerUserId, outcome, isDefault: true, respondedAt: now } });
        if (outcome === 'REFUND') await refundPreorderInTx(tx, preorder, { reason: 'DELAY_OPT_OUT', initiatedBy: 'SYSTEM', now, cancelReason: 'Dispatch delay: default refund applied' });
      }
      await tx.batchAmendment.update({ where: { id: row.id }, data: { appliedAt: now } });
      await audit(tx, systemActor(`amendment-default:${row.id}`), { organisationId: batch.organisationId, action: 'batch.delay_applied', resourceType: 'BatchAmendment', resourceId: row.id, metadata: { outcome, defaulted: silent.length } });
    });
  }
  return due.length;
}

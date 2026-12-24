import type { AdminQueue, AdminQueueItemDto, RefundDto } from '@hunchlabs/contracts';
import type { $Enums, Prisma } from '@hunchlabs/database';

import { audit, type MoneyActor } from '../audit.js';
import type { MoneyContext } from '../context.js';
import { inTx, lockRow } from '../db.js';
import { conflict, notFound } from '../errors.js';

export function refundDto(r: Prisma.RefundGetPayload<object>): RefundDto {
  return {
    id: r.id,
    preorderId: r.preorderId,
    paymentId: r.paymentId,
    amountMinor: Number(r.amountMinor),
    reason: r.reason,
    status: r.status,
    providerRefundId: r.providerRefundId,
    arn: r.arn,
    failureCode: r.lastError,
    attempts: r.attempts,
    initiatedAt: r.initiatedAt.toISOString(),
    processedAt: r.processedAt ? r.processedAt.toISOString() : null,
  };
}

export async function getRefund(ctx: MoneyContext, refundId: string): Promise<RefundDto> {
  const row = await ctx.db.refund.findUnique({ where: { id: refundId } });
  if (!row) throw notFound('Refund');
  return refundDto(row);
}

export type MoneyAdminQueue = Extract<AdminQueue, 'risk' | 'grievances' | 'refund-failures' | 'payout-approvals' | 'chargebacks'>;
export const MONEY_ADMIN_QUEUES: readonly MoneyAdminQueue[] = ['risk', 'grievances', 'refund-failures', 'payout-approvals', 'chargebacks'];

interface QueueQuery {
  limit: number;
  cursor?: string;
  overdueOnly?: boolean;
}

/** Cursor = `<createdAt ISO>|<id>` of the last item (stable keyset pagination, oldest first). */
function decodeCursor(cursor?: string): { at: Date; id: string } | null {
  if (!cursor) return null;
  const [at, id] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  if (!at || !id || Number.isNaN(Date.parse(at))) return null;
  return { at: new Date(at), id };
}
const encodeCursor = (at: Date, id: string) => Buffer.from(`${at.toISOString()}|${id}`, 'utf8').toString('base64url');

function after(cursor: { at: Date; id: string } | null) {
  return cursor ? { OR: [{ createdAt: { gt: cursor.at } }, { createdAt: cursor.at, id: { gt: cursor.id } }] } : {};
}

function page<T extends { createdAt: Date; id: string }>(rows: T[], limit: number, map: (row: T) => AdminQueueItemDto) {
  const items = rows.slice(0, limit);
  const last = items[items.length - 1];
  return { items: items.map(map), nextCursor: rows.length > limit && last ? encodeCursor(last.createdAt, last.id) : null };
}

/**
 * Staff work queues owned by the money engine (`GET /admin/queues/:queue`): open risk signals,
 * open grievances (by SLA), refunds needing a human, payouts awaiting PO verification or approval,
 * open chargebacks (by respond-by).
 */
export async function moneyAdminQueue(ctx: MoneyContext, queue: MoneyAdminQueue, query: QueueQuery): Promise<{ items: AdminQueueItemDto[]; nextCursor: string | null }> {
  const cursor = decodeCursor(query.cursor);
  const take = query.limit + 1;
  const orderBy = [{ createdAt: 'asc' as const }, { id: 'asc' as const }];
  const now = ctx.now();
  switch (queue) {
    case 'risk': {
      const rows = await ctx.db.riskSignal.findMany({ where: { resolvedAt: null, ...after(cursor) }, orderBy, take });
      const batches = await ctx.db.batch.findMany({ where: { id: { in: rows.map((r) => r.batchId).filter((v): v is string => Boolean(v)) } }, select: { id: true, organisationId: true } });
      const orgOf = new Map(batches.map((b) => [b.id, b.organisationId]));
      return page(rows, query.limit, (r) => ({
        id: r.id,
        queue,
        subjectType: r.subjectType,
        subjectId: r.subjectId,
        organisationId: r.batchId ? (orgOf.get(r.batchId) ?? null) : null,
        title: `${r.code} (score ${r.score})`,
        status: 'OPEN',
        assignedToUserId: null,
        slaDueAt: new Date(r.createdAt.getTime() + 86_400_000).toISOString(),
        createdAt: r.createdAt.toISOString(),
      }));
    }
    case 'grievances': {
      const open: $Enums.GrievanceStatus[] = ['OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'AWAITING_BUYER', 'ESCALATED'];
      const rows = await ctx.db.grievance.findMany({
        where: { status: { in: open }, ...(query.overdueOnly ? { OR: [{ acknowledgedAt: null, acknowledgeBy: { lt: now } }, { resolveBy: { lt: now } }] } : {}), ...after(cursor) },
        orderBy,
        take,
      });
      return page(rows, query.limit, (g) => ({
        id: g.id,
        queue,
        subjectType: 'Grievance',
        subjectId: g.id,
        organisationId: g.organisationId,
        title: `${g.ticketNumber} · ${g.category}`,
        status: g.status,
        assignedToUserId: null,
        slaDueAt: (g.acknowledgedAt ? g.resolveBy : g.acknowledgeBy).toISOString(),
        createdAt: g.createdAt.toISOString(),
      }));
    }
    case 'refund-failures': {
      const rows = await ctx.db.refund.findMany({ where: { status: { in: ['MANUAL_REQUIRED', 'FAILED'] }, ...after(cursor) }, orderBy, take });
      return page(rows, query.limit, (r) => ({
        id: r.id,
        queue,
        subjectType: 'Refund',
        subjectId: r.id,
        organisationId: r.organisationId,
        title: `${r.reason} refund · ₹${(Number(r.amountMinor) / 100).toFixed(2)}${r.manualPayoutRef ? ' · manual payment recorded' : ''}`,
        status: r.status,
        assignedToUserId: null,
        slaDueAt: new Date(r.initiatedAt.getTime() + ctx.config.refundRetryWindowHours * 3_600_000).toISOString(),
        createdAt: r.createdAt.toISOString(),
      }));
    }
    case 'payout-approvals': {
      const rows = await ctx.db.payout.findMany({
        where: { OR: [{ status: 'AWAITING_APPROVAL' }, { status: 'SCHEDULED', type: 'PRODUCTION_ADVANCE' }], ...after(cursor) },
        orderBy,
        take,
      });
      return page(rows, query.limit, (p) => ({
        id: p.id,
        queue,
        subjectType: 'Payout',
        subjectId: p.id,
        organisationId: p.organisationId,
        title: `${p.type} · net ₹${(Number(p.netMinor) / 100).toFixed(2)}${p.status === 'SCHEDULED' ? ' · PO verification' : ''}`,
        status: p.status,
        assignedToUserId: null,
        slaDueAt: null,
        createdAt: p.createdAt.toISOString(),
      }));
    }
    case 'chargebacks': {
      const rows = await ctx.db.chargeback.findMany({ where: { status: { in: ['OPEN', 'EVIDENCE_SUBMITTED'] }, ...after(cursor) }, orderBy, take });
      return page(rows, query.limit, (c) => ({
        id: c.id,
        queue,
        subjectType: 'Chargeback',
        subjectId: c.id,
        organisationId: c.organisationId,
        title: `${c.reasonCode} · ₹${(Number(c.amountMinor) / 100).toFixed(2)}`,
        status: c.status,
        assignedToUserId: null,
        slaDueAt: c.respondBy.toISOString(),
        createdAt: c.createdAt.toISOString(),
      }));
    }
    default:
      throw notFound('Queue');
  }
}

/**
 * `POST /admin/chargebacks/:id/accept`: HunchLabs concedes the dispute. The loss is booked when
 * the provider confirms (`dispute.lost`), so the ledger never moves on a staff click alone.
 */
export async function acceptChargeback(ctx: MoneyContext, actor: MoneyActor, chargebackId: string, note: string): Promise<{ id: string; status: string }> {
  return inTx(ctx.db, async (tx) => {
    if (!(await lockRow(tx, 'chargebacks', chargebackId))) throw notFound('Chargeback');
    const chargeback = await tx.chargeback.findUniqueOrThrow({ where: { id: chargebackId } });
    if (chargeback.status !== 'OPEN' && chargeback.status !== 'EVIDENCE_SUBMITTED') throw conflict('The chargeback is already resolved.', { status: chargeback.status });
    await tx.chargeback.update({ where: { id: chargebackId }, data: { status: 'ACCEPTED' } });
    await audit(tx, actor, { organisationId: chargeback.organisationId, action: 'chargeback.accepted', resourceType: 'Chargeback', resourceId: chargebackId, metadata: { note: note.slice(0, 500) } });
    return { id: chargebackId, status: 'ACCEPTED' };
  });
}

export interface ChargebackView {
  id: string;
  paymentId: string;
  preorderId: string | null;
  organisationId: string;
  providerDisputeId: string;
  reasonCode: string;
  amountMinor: number;
  status: $Enums.ChargebackStatus;
  respondBy: string;
  evidenceAssetIds: string[];
  resolvedAt: string | null;
  createdAt: string;
}

export async function getChargeback(ctx: MoneyContext, chargebackId: string): Promise<ChargebackView> {
  const c = await ctx.db.chargeback.findUnique({ where: { id: chargebackId } });
  if (!c) throw notFound('Chargeback');
  return {
    id: c.id,
    paymentId: c.paymentId,
    preorderId: c.preorderId,
    organisationId: c.organisationId,
    providerDisputeId: c.providerDisputeId,
    reasonCode: c.reasonCode,
    amountMinor: Number(c.amountMinor),
    status: c.status,
    respondBy: c.respondBy.toISOString(),
    evidenceAssetIds: c.evidenceAssetIds,
    resolvedAt: c.resolvedAt ? c.resolvedAt.toISOString() : null,
    createdAt: c.createdAt.toISOString(),
  };
}

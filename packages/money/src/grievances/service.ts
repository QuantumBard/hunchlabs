import type { GrievanceDto } from '@hunchlabs/contracts';
import type { $Enums, Prisma } from '@hunchlabs/database';
import { assertGrievanceTransition, canTransitionGrievance } from '@hunchlabs/domain';

import { audit, type MoneyActor, systemActor } from '../audit.js';
import type { MoneyContext } from '../context.js';
import { advisoryLock, inTx, lockRow, type MoneyTx } from '../db.js';
import { conflict, notFound, semantic } from '../errors.js';
import { appendOutbox } from '../outbox.js';
import { createRefundInTx, refundPreorderInTx } from '../refunds/service.js';
import { addDays, addHours, isoOrNull, istYearSuffix } from '../util.js';

type GrievanceStatus = $Enums.GrievanceStatus;
type GrievanceRow = Prisma.GrievanceGetPayload<{ include: { responses: true } }>;

export const CLOSED_GRIEVANCE: GrievanceStatus[] = ['RESOLVED', 'CLOSED'];
export const OPEN_GRIEVANCE_STATUSES: GrievanceStatus[] = ['OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'AWAITING_BUYER', 'ESCALATED'];
/** Seller/platform alert threshold: 80 % of an SLA window used. */
export const GRIEVANCE_SLA_WARNING_RATIO = 0.8;
const RESOLVED_AUTO_CLOSE_DAYS = 7;

const SUBJECT_SEPARATOR = '\n\n';

export function grievanceDto(g: GrievanceRow): GrievanceDto {
  const split = g.description.indexOf(SUBJECT_SEPARATOR);
  const subject = split > 0 ? g.description.slice(0, split) : g.description.slice(0, 120);
  return {
    id: g.id,
    ticketNumber: g.ticketNumber,
    category: g.category,
    status: g.status,
    subject,
    preorderId: g.preorderId,
    batchId: g.batchId,
    organisationId: g.organisationId,
    acknowledgeBy: g.acknowledgeBy.toISOString(),
    resolveBy: g.resolveBy.toISOString(),
    acknowledgedAt: isoOrNull(g.acknowledgedAt),
    resolvedAt: isoOrNull(g.resolvedAt),
    resolution: g.resolution,
    refundId: g.refundId,
    messages: [...g.responses]
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))
      .map((r) => ({
        id: r.id,
        authorRole: r.authorRole === 'STAFF' ? ('PLATFORM' as const) : (r.authorRole as 'BUYER' | 'SELLER'),
        body: r.body,
        evidenceAssetIds: r.evidenceAssetIds,
        createdAt: r.createdAt.toISOString(),
      })),
    createdAt: g.createdAt.toISOString(),
  };
}

async function nextTicketNumber(tx: MoneyTx, now: Date): Promise<string> {
  const prefix = `HL-GR-${istYearSuffix(now)}-`;
  await advisoryLock(tx, `grievance-ticket:${prefix}`);
  const rows = await tx.$queryRaw<Array<{ max: number | null }>>`
    SELECT max(substring(ticket_number from ${prefix.length + 1})::int) AS max
    FROM public.grievances WHERE ticket_number LIKE ${`${prefix}%`}`;
  const next = (rows[0]?.max ?? 0) + 1;
  return `${prefix}${String(next).padStart(6, '0')}`;
}

const GRIEVANCE_STATES: GrievanceStatus[] = ['OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'AWAITING_BUYER', 'RESOLVED', 'CLOSED', 'ESCALATED'];

/** Shortest legal path (the state machine has no shortcuts); ESCALATED / AWAITING_BUYER are only entered when targeted. */
export function grievancePath(from: GrievanceStatus, to: GrievanceStatus): GrievanceStatus[] {
  if (from === to) return [];
  const prev = new Map<GrievanceStatus, GrievanceStatus>();
  const seen = new Set<GrievanceStatus>([from]);
  const queue: GrievanceStatus[] = [from];
  while (queue.length > 0) {
    const state = queue.shift() as GrievanceStatus;
    for (const next of GRIEVANCE_STATES) {
      if (seen.has(next) || !canTransitionGrievance(state, next)) continue;
      if ((next === 'ESCALATED' || next === 'AWAITING_BUYER') && next !== to) continue;
      seen.add(next);
      prev.set(next, state);
      if (next === to) {
        const path: GrievanceStatus[] = [to];
        let cursor = state;
        while (cursor !== from) {
          path.unshift(cursor);
          cursor = prev.get(cursor) as GrievanceStatus;
        }
        return path;
      }
      queue.push(next);
    }
  }
  assertGrievanceTransition(from, to);
  return [to];
}

async function walkTo(tx: MoneyTx, g: { id: string; status: GrievanceStatus }, target: GrievanceStatus, now: Date, data: Prisma.GrievanceUncheckedUpdateManyInput = {}): Promise<GrievanceStatus> {
  let from = g.status;
  for (const step of grievancePath(g.status, target)) {
    assertGrievanceTransition(from, step);
    const result = await tx.grievance.updateMany({
      where: { id: g.id, status: from },
      data: { status: step, ...(step === 'ACKNOWLEDGED' ? { acknowledgedAt: now } : {}), ...(step === target ? data : {}) },
    });
    if (result.count !== 1) throw conflict('The grievance changed concurrently.');
    from = step;
  }
  return from;
}

export interface CreateGrievanceInput {
  category: $Enums.GrievanceCategory;
  preorderId?: string;
  batchId?: string;
  subject: string;
  description: string;
  evidenceAssetIds: string[];
}

/** `POST /me/grievances` (buyer): ticket number returned immediately; 48 h acknowledgement and 30-day resolution SLAs. */
export async function createGrievance(ctx: MoneyContext, actor: MoneyActor & { userId: string }, input: CreateGrievanceInput): Promise<GrievanceDto> {
  const now = ctx.now();
  const id = await inTx(ctx.db, async (tx) => {
    let batchId = input.batchId ?? null;
    let organisationId: string | null = null;
    if (input.preorderId) {
      const preorder = await tx.preorder.findFirst({ where: { id: input.preorderId, buyerUserId: actor.userId }, select: { batchId: true, organisationId: true } });
      if (!preorder) throw notFound('Pre-order');
      batchId = preorder.batchId;
      organisationId = preorder.organisationId;
    } else if (batchId) {
      const batch = await tx.batch.findUnique({ where: { id: batchId }, select: { organisationId: true } });
      if (!batch) throw notFound('Batch');
      organisationId = batch.organisationId;
    } else if (input.category !== 'OTHER' && input.category !== 'LISTING_CONCERN') {
      throw semantic('Order-related grievances need a preorderId.');
    }
    const ticketNumber = await nextTicketNumber(tx, now);
    const grievance = await tx.grievance.create({
      data: {
        ticketNumber,
        preorderId: input.preorderId ?? null,
        batchId,
        organisationId,
        raisedByUserId: actor.userId,
        category: input.category,
        description: `${input.subject.trim()}${SUBJECT_SEPARATOR}${input.description.trim()}`,
        status: 'OPEN',
        acknowledgeBy: addHours(now, ctx.config.grievanceAckHours),
        resolveBy: addDays(now, ctx.config.grievanceResolveDays),
        responses: { create: { authorUserId: actor.userId, authorRole: 'BUYER', body: input.description.trim(), evidenceAssetIds: input.evidenceAssetIds } },
      },
    });
    await appendOutbox(tx, { eventType: 'grievance.opened', aggregateId: grievance.id, payload: { ticketNumber, category: input.category } });
    await audit(tx, actor, {
      organisationId,
      action: 'grievance.opened',
      resourceType: 'Grievance',
      resourceId: grievance.id,
      metadata: { ticketNumber, category: input.category, preorderId: input.preorderId ?? null },
    });
    return grievance.id;
  });
  return getGrievance(ctx, id);
}

export async function getGrievance(ctx: MoneyContext, id: string, scope: { buyerUserId?: string; organisationId?: string } = {}): Promise<GrievanceDto> {
  const g = await ctx.db.grievance.findUnique({ where: { id }, include: { responses: true } });
  if (!g) throw notFound('Grievance');
  if (scope.buyerUserId && g.raisedByUserId !== scope.buyerUserId) throw notFound('Grievance');
  if (scope.organisationId && g.organisationId !== scope.organisationId) throw notFound('Grievance');
  return grievanceDto(g);
}

export async function listGrievances(
  ctx: MoneyContext,
  scope: { buyerUserId?: string; organisationId?: string },
  query: { status?: GrievanceStatus; category?: $Enums.GrievanceCategory; limit: number; cursor?: string },
): Promise<{ items: GrievanceDto[]; nextCursor: string | null }> {
  const where: Prisma.GrievanceWhereInput = {
    ...(scope.buyerUserId ? { raisedByUserId: scope.buyerUserId } : {}),
    ...(scope.organisationId ? { organisationId: scope.organisationId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.category ? { category: query.category } : {}),
  };
  const rows = await ctx.db.grievance.findMany({
    where,
    include: { responses: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });
  const page = rows.slice(0, query.limit);
  return { items: page.map(grievanceDto), nextCursor: rows.length > query.limit ? (page[page.length - 1]?.id ?? null) : null };
}

/**
 * Adds a message. Buyer follow-ups need the case open (AWAITING_BUYER → IN_PROGRESS). A seller or
 * platform reply acknowledges an OPEN case (that stops the 48 h timer) and moves it forward.
 */
export async function respondToGrievance(
  ctx: MoneyContext,
  actor: MoneyActor & { userId: string },
  grievanceId: string,
  role: 'BUYER' | 'SELLER' | 'STAFF',
  input: { body: string; evidenceAssetIds: string[]; awaitBuyer?: boolean },
  scope: { buyerUserId?: string; organisationId?: string } = {},
): Promise<GrievanceDto> {
  const now = ctx.now();
  await inTx(ctx.db, async (tx) => {
    if (!(await lockRow(tx, 'grievances', grievanceId))) throw notFound('Grievance');
    const g = await tx.grievance.findUniqueOrThrow({ where: { id: grievanceId } });
    if (scope.buyerUserId && g.raisedByUserId !== scope.buyerUserId) throw notFound('Grievance');
    if (scope.organisationId && g.organisationId !== scope.organisationId) throw notFound('Grievance');
    if (g.status === 'CLOSED') throw conflict('This grievance is closed.');
    if (g.status === 'RESOLVED' && role !== 'BUYER') throw conflict('This grievance is resolved.');
    await tx.grievanceResponse.create({ data: { grievanceId, authorUserId: actor.userId, authorRole: role, body: input.body, evidenceAssetIds: input.evidenceAssetIds } });
    if (role === 'BUYER') {
      if (g.status === 'AWAITING_BUYER') await walkTo(tx, g, 'IN_PROGRESS', now);
      // A buyer reply on a RESOLVED case reopens it for the grievance officer.
      if (g.status === 'RESOLVED') await walkTo(tx, g, 'ESCALATED', now);
    } else if (input.awaitBuyer && g.status !== 'AWAITING_BUYER') {
      await walkTo(tx, g, 'AWAITING_BUYER', now);
    } else if (g.status === 'OPEN') {
      await walkTo(tx, g, 'ACKNOWLEDGED', now);
    } else if (g.status === 'ACKNOWLEDGED' || g.status === 'ESCALATED') {
      await walkTo(tx, g, 'IN_PROGRESS', now);
    }
    await audit(tx, actor, { organisationId: g.organisationId, action: 'grievance.responded', resourceType: 'Grievance', resourceId: grievanceId, metadata: { role } });
  });
  return getGrievance(ctx, grievanceId);
}

export type GrievanceRemedy = 'NONE' | 'REFUND_FULL' | 'REFUND_PARTIAL' | 'REPLACEMENT' | 'OTHER';

const SHIPPED_STATUSES: $Enums.PreorderStatus[] = ['SHIPPED', 'DELIVERY_EXCEPTION', 'DELIVERED', 'COMPLETED'];

/**
 * Grievance officer resolution (`admin.grievance:resolve`). A refund remedy creates a
 * `Refund(GRIEVANCE_UPHELD)` linked to the ticket. For goods already shipped the money is
 * returned without unwinding the order (the seller's held holdback is reversed first); a full
 * refund before shipping takes the pre-order out of the batch.
 */
export async function resolveGrievance(
  ctx: MoneyContext,
  actor: MoneyActor & { userId: string },
  grievanceId: string,
  input: { resolution: string; remedy: GrievanceRemedy; refundAmountMinor?: bigint },
): Promise<GrievanceDto> {
  const now = ctx.now();
  await inTx(ctx.db, async (tx) => {
    const head = await tx.grievance.findUnique({ where: { id: grievanceId }, select: { preorderId: true, batchId: true } });
    if (!head) throw notFound('Grievance');
    if (head.batchId) await lockRow(tx, 'batches', head.batchId);
    await lockRow(tx, 'grievances', grievanceId);
    const g = await tx.grievance.findUniqueOrThrow({ where: { id: grievanceId } });
    if (CLOSED_GRIEVANCE.includes(g.status)) throw conflict('This grievance is already resolved.');
    let refundId: string | null = null;
    if (input.remedy === 'REFUND_FULL' || input.remedy === 'REFUND_PARTIAL') {
      if (!g.preorderId) throw semantic('Only order grievances can be resolved with a refund.');
      await lockRow(tx, 'preorders', g.preorderId);
      const preorder = await tx.preorder.findUniqueOrThrow({ where: { id: g.preorderId } });
      const amountMinor = input.remedy === 'REFUND_PARTIAL' ? input.refundAmountMinor : undefined;
      if (input.remedy === 'REFUND_PARTIAL' && (!amountMinor || amountMinor <= 0n)) throw semantic('refundAmountMinor is required for a partial refund.');
      const key = `refund:${preorder.id}:GRIEVANCE_UPHELD:${grievanceId}`;
      const initiatedBy = `ADMIN:${actor.userId}`;
      let refund: { refundId: string } | null;
      if (preorder.status === 'SHIPPED') {
        throw conflict('The shipment is still in transit. Mark it delivered, lost or damaged first.');
      } else if (SHIPPED_STATUSES.includes(preorder.status) || amountMinor !== undefined) {
        refund = await createRefundInTx(tx, { preorderId: preorder.id, reason: 'GRIEVANCE_UPHELD', initiatedBy, idempotencyKey: key, ...(amountMinor !== undefined ? { amountMinor } : {}) });
      } else if (preorder.status === 'CONFIRMED' || preorder.status === 'LOCKED') {
        refund = await refundPreorderInTx(tx, preorder, { reason: 'GRIEVANCE_UPHELD', initiatedBy, now, cancelReason: `Grievance ${g.ticketNumber} upheld`, idempotencyKey: key });
      } else {
        refund = await createRefundInTx(tx, { preorderId: preorder.id, reason: 'GRIEVANCE_UPHELD', initiatedBy, idempotencyKey: key });
      }
      if (!refund) throw conflict('Nothing is left to refund on this pre-order.');
      refundId = refund.refundId;
    }
    await walkTo(tx, g, 'RESOLVED', now, { resolvedAt: now, resolution: `[${input.remedy}] ${input.resolution}`.slice(0, 2000), ...(refundId ? { refundId } : {}) });
    await tx.grievanceResponse.create({ data: { grievanceId, authorUserId: actor.userId, authorRole: 'STAFF', body: input.resolution, evidenceAssetIds: [] } });
    await appendOutbox(tx, { eventType: 'grievance.resolved', aggregateId: grievanceId, payload: { ticketNumber: g.ticketNumber, category: g.category } });
    await audit(tx, actor, {
      organisationId: g.organisationId,
      action: 'grievance.resolved',
      resourceType: 'Grievance',
      resourceId: grievanceId,
      reason: input.resolution,
      metadata: { remedy: input.remedy, refundId, refundAmountMinor: input.refundAmountMinor !== undefined ? Number(input.refundAmountMinor) : null },
    });
  });
  return getGrievance(ctx, grievanceId);
}

/**
 * SLA timers (worker): an unacknowledged case past 48 h, or an unresolved one past 30 days, is
 * ESCALATED to the grievance officer; at 80 % of either window an alert is recorded once.
 * Resolved cases close after 7 days without a buyer reply.
 */
export async function sweepGrievanceSlas(ctx: MoneyContext): Promise<{ warned: number; escalated: number; closed: number }> {
  const now = ctx.now();
  let warned = 0;
  let escalated = 0;
  let closed = 0;
  const open = await ctx.db.grievance.findMany({ where: { status: { in: OPEN_GRIEVANCE_STATUSES } }, select: { id: true, status: true, createdAt: true, acknowledgeBy: true, resolveBy: true, acknowledgedAt: true, organisationId: true, ticketNumber: true } });
  for (const g of open) {
    const ackBreached = g.status === 'OPEN' && g.acknowledgeBy.getTime() <= now.getTime();
    const resolveBreached = g.status !== 'ESCALATED' && g.resolveBy.getTime() <= now.getTime();
    if ((ackBreached || resolveBreached) && g.status !== 'ESCALATED') {
      await inTx(ctx.db, async (tx) => {
        await lockRow(tx, 'grievances', g.id);
        const fresh = await tx.grievance.findUniqueOrThrow({ where: { id: g.id } });
        if (!canTransitionGrievance(fresh.status, 'ESCALATED')) return;
        await walkTo(tx, fresh, 'ESCALATED', now);
        await audit(tx, systemActor(`grievance-sla:${g.id}`), {
          organisationId: g.organisationId,
          action: 'grievance.sla_breached',
          resourceType: 'Grievance',
          resourceId: g.id,
          metadata: { kind: ackBreached ? 'ACKNOWLEDGE' : 'RESOLVE', ticketNumber: g.ticketNumber },
        });
      });
      escalated += 1;
      continue;
    }
    const checks: Array<{ kind: 'ACKNOWLEDGE' | 'RESOLVE'; start: Date; end: Date; applies: boolean }> = [
      { kind: 'ACKNOWLEDGE', start: g.createdAt, end: g.acknowledgeBy, applies: g.status === 'OPEN' },
      { kind: 'RESOLVE', start: g.createdAt, end: g.resolveBy, applies: true },
    ];
    for (const check of checks) {
      if (!check.applies) continue;
      const warnAt = check.start.getTime() + (check.end.getTime() - check.start.getTime()) * GRIEVANCE_SLA_WARNING_RATIO;
      if (now.getTime() < warnAt || now.getTime() >= check.end.getTime()) continue;
      const already = await ctx.db.auditLog.findFirst({ where: { resourceType: 'Grievance', resourceId: g.id, action: 'grievance.sla_warning', metadata: { path: ['kind'], equals: check.kind } } });
      if (already) continue;
      await inTx(ctx.db, (tx) =>
        audit(tx, systemActor(`grievance-sla:${g.id}`), {
          organisationId: g.organisationId,
          action: 'grievance.sla_warning',
          resourceType: 'Grievance',
          resourceId: g.id,
          metadata: { kind: check.kind, dueAt: check.end.toISOString(), ticketNumber: g.ticketNumber },
        }),
      );
      warned += 1;
    }
  }
  const resolved = await ctx.db.grievance.findMany({ where: { status: 'RESOLVED', resolvedAt: { lte: addDays(now, -RESOLVED_AUTO_CLOSE_DAYS) } }, select: { id: true } });
  for (const g of resolved) {
    const result = await ctx.db.grievance.updateMany({ where: { id: g.id, status: 'RESOLVED' }, data: { status: 'CLOSED' } });
    closed += result.count;
  }
  return { warned, escalated, closed };
}

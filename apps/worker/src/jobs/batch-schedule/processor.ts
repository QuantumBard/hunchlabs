import { COMMERCE_EVENT_AGGREGATE, type CommerceEventType, type OutboxEventPayload, parseOutboxEventPayload } from '@hunchlabs/contracts';
import type { Prisma, PrismaClient } from '@hunchlabs/database';
import { COUNTING_PREORDER_STATUSES, isProgressPublic } from '@hunchlabs/domain';

import { cutoffRemindersDue, nextMilestone, percentOfTarget } from './planner.js';

/** Batches whose funding is still open (reminders, milestones, visibility). */
const OPEN_STATUSES = ['LIVE', 'PAUSED', 'CLOSING'] as const;
const COUNTING = [...COUNTING_PREORDER_STATUSES] as string[];

type Tx = Prisma.TransactionClient;
export type BatchScheduleDb = Pick<PrismaClient, '$transaction' | '$queryRaw' | 'batch'>;

export interface BatchScheduleResult {
  opened: string[];
  cutoffReminders: string[];
  milestones: Array<{ batchId: string; pct: number }>;
  thresholdReached: string[];
  progressPublic: string[];
}

export interface BatchScheduleDeps {
  db: BatchScheduleDb;
  now?: () => Date;
}

/**
 * `batch-schedule` tick (every minute, Plan 02 §11.7): opens SCHEDULED batches at `opensAt`,
 * sends `batch.cutoff_approaching` at T-48h / T-6h, `batch.progress_milestone` at
 * 25/50/75/90/100 %, `batch.threshold_reached` once, and stamps `progressPublicAt` (Plan 03
 * D11). Idempotent: every write is conditional and every event is deduplicated against the
 * outbox under a row lock, so overlapping or repeated ticks never double-send.
 * Funding evaluation at `closeAt` is the money module's `funding-evaluation` job.
 */
export function createBatchScheduleProcessor(deps: BatchScheduleDeps) {
  return async (): Promise<BatchScheduleResult> => runBatchScheduleTick(deps.db, deps.now ? deps.now() : new Date());
}

export async function runBatchScheduleTick(db: BatchScheduleDb, now: Date): Promise<BatchScheduleResult> {
  const result: BatchScheduleResult = { opened: [], cutoffReminders: [], milestones: [], thresholdReached: [], progressPublic: [] };

  // 1. SCHEDULED → LIVE at opensAt.
  const due = await db.batch.findMany({
    where: { status: 'SCHEDULED', currentTerms: { is: { status: 'PUBLISHED', opensAt: { lte: now } } } },
    select: { id: true, organisationId: true },
    take: 200,
  });
  for (const batch of due) {
    const opened = await db.$transaction(async (tx) => {
      const updated = await tx.batch.updateMany({ where: { id: batch.id, status: 'SCHEDULED' }, data: { status: 'LIVE', openedAt: now } });
      if (updated.count !== 1) return false;
      await tx.organisation.updateMany({ where: { id: batch.organisationId, slugLockedAt: null }, data: { slugLockedAt: now } });
      await appendEvent(tx, 'batch.opened', batch.id, { batchId: batch.id });
      return true;
    });
    if (opened) result.opened.push(batch.id);
  }

  // 2. Open batches: reminders, milestones, threshold, public progress.
  const open = await db.batch.findMany({
    where: { status: { in: [...OPEN_STATUSES] }, currentTerms: { is: { status: 'PUBLISHED' } } },
    select: {
      id: true,
      status: true,
      closeRequestedAt: true,
      thresholdReachedAt: true,
      progressPublicAt: true,
      currentTerms: { select: { cutoffAt: true, targetCapitalMinor: true } },
    },
    take: 1_000,
  });
  if (open.length === 0) return result;
  const totals = await committedTotals(db, open.map((batch) => batch.id));

  for (const batch of open) {
    const terms = batch.currentTerms;
    if (!terms) continue;
    const total = totals.get(batch.id) ?? { capital: 0n, buyers: 0 };
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM batches WHERE id = ${batch.id}::uuid FOR UPDATE`;

      if ((batch.status === 'LIVE' || batch.status === 'PAUSED') && !batch.closeRequestedAt) {
        const wanted = cutoffRemindersDue(terms.cutoffAt, now);
        if (wanted > 0) {
          const cutoffAt = terms.cutoffAt.toISOString();
          const sent = await tx.outboxEvent.count({
            where: { aggregateId: batch.id, eventType: 'batch.cutoff_approaching', payload: { path: ['cutoffAt'], equals: cutoffAt } },
          });
          if (sent < wanted) {
            await appendEvent(tx, 'batch.cutoff_approaching', batch.id, {
              batchId: batch.id,
              cutoffAt,
              pct: percentOfTarget(total.capital, terms.targetCapitalMinor),
            });
            result.cutoffReminders.push(batch.id);
          }
        }
      }

      const announced = await tx.outboxEvent.findMany({
        where: { aggregateId: batch.id, eventType: 'batch.progress_milestone' },
        select: { payload: true },
      });
      const highest = announced.reduce<number | null>((max, row) => {
        const pct = (row.payload as { pct?: unknown } | null)?.pct;
        return typeof pct === 'number' && (max === null || pct > max) ? pct : max;
      }, null);
      const milestone = nextMilestone(total.capital, terms.targetCapitalMinor, highest);
      if (milestone !== null) {
        await appendEvent(tx, 'batch.progress_milestone', batch.id, {
          batchId: batch.id,
          pct: milestone,
          committedCapitalMinor: Number(total.capital),
        });
        result.milestones.push({ batchId: batch.id, pct: milestone });
      }

      if (total.capital >= terms.targetCapitalMinor && !batch.thresholdReachedAt) {
        const stamped = await tx.batch.updateMany({ where: { id: batch.id, thresholdReachedAt: null }, data: { thresholdReachedAt: now } });
        if (stamped.count === 1) {
          await appendEvent(tx, 'batch.threshold_reached', batch.id, { batchId: batch.id });
          result.thresholdReached.push(batch.id);
        }
      }

      if (
        !batch.progressPublicAt &&
        isProgressPublic({ committedCapitalMinor: total.capital, targetCapitalMinor: terms.targetCapitalMinor, buyerCount: total.buyers })
      ) {
        const stamped = await tx.batch.updateMany({ where: { id: batch.id, progressPublicAt: null }, data: { progressPublicAt: now } });
        if (stamped.count === 1) result.progressPublic.push(batch.id);
      }
    });
  }
  return result;
}

/** Committed capital and distinct buyers from counting, risk-clear pre-orders (I-3). */
async function committedTotals(db: BatchScheduleDb, ids: string[]): Promise<Map<string, { capital: bigint; buyers: number }>> {
  // SUM(bigint) is `numeric` in Postgres, which Prisma returns as a Decimal: cast it back to
  // bigint in SQL, and convert defensively so BigInt arithmetic never sees a Decimal.
  const rows = await db.$queryRaw<Array<{ batch_id: string; capital: bigint | number | Prisma.Decimal | null; buyers: bigint | number }>>`
    SELECT p.batch_id::text AS batch_id,
           SUM(p.items_subtotal_minor)::bigint AS capital,
           COUNT(DISTINCT p.buyer_user_id) AS buyers
      FROM preorders p
     WHERE p.batch_id = ANY(${ids}::uuid[])
       AND p.status::text = ANY(${COUNTING}::text[])
       AND p.risk_status::text = 'CLEAR'
     GROUP BY p.batch_id`;
  return new Map(rows.map((row) => [row.batch_id, { capital: toBigInt(row.capital), buyers: Number(row.buyers) }]));
}

function toBigInt(value: bigint | number | Prisma.Decimal | null): bigint {
  if (value === null) return 0n;
  return typeof value === 'bigint' ? value : BigInt(value.toString());
}

async function appendEvent<T extends CommerceEventType>(tx: Tx, eventType: T, aggregateId: string, payload: OutboxEventPayload<T>): Promise<void> {
  const parsed = parseOutboxEventPayload(eventType, payload);
  await tx.outboxEvent.create({
    data: { eventType, aggregateType: COMMERCE_EVENT_AGGREGATE[eventType], aggregateId, payload: parsed as Prisma.InputJsonValue },
  });
}

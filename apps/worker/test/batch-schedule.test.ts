import { randomUUID } from 'node:crypto';

import { Prisma } from '@hunchlabs/database';
import { describe, expect, it } from 'vitest';

import { cutoffRemindersDue, nextMilestone, percentOfTarget } from '../src/jobs/batch-schedule/planner.js';
import { type BatchScheduleDb, createBatchScheduleProcessor, runBatchScheduleTick } from '../src/jobs/batch-schedule/processor.js';

const HOUR = 3_600_000;
const NOW = new Date('2026-12-24T10:00:00Z');
const at = (offsetMs: number) => new Date(NOW.getTime() + offsetMs);

interface FakeBatch {
  id: string;
  organisationId: string;
  status: string;
  openedAt: Date | null;
  closeRequestedAt: Date | null;
  thresholdReachedAt: Date | null;
  progressPublicAt: Date | null;
  terms: { status: string; opensAt: Date; cutoffAt: Date; targetCapitalMinor: bigint };
}
interface FakeEvent {
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  payload: Record<string, unknown>;
}

/** In-memory stand-in for the Prisma calls the processor makes. */
function fakeDb(batches: FakeBatch[], totals: Record<string, { capital: bigint | Prisma.Decimal; buyers: number }> = {}) {
  const events: FakeEvent[] = [];
  const slugLocked = new Set<string>();
  const matches = (batch: FakeBatch, where: Record<string, unknown>) =>
    Object.entries(where).every(([key, value]) => (key === 'id' ? batch.id === value : (batch as unknown as Record<string, unknown>)[key] === value));

  const client = {
    batch: {
      findMany: async ({ where }: { where: { status: unknown; currentTerms: { is: { opensAt?: { lte: Date } } } } }) => {
        if (where.status === 'SCHEDULED') {
          const lte = where.currentTerms.is.opensAt!.lte;
          return batches
            .filter((batch) => batch.status === 'SCHEDULED' && batch.terms.status === 'PUBLISHED' && batch.terms.opensAt <= lte)
            .map((batch) => ({ id: batch.id, organisationId: batch.organisationId }));
        }
        const statuses = (where.status as { in: string[] }).in;
        return batches
          .filter((batch) => statuses.includes(batch.status) && batch.terms.status === 'PUBLISHED')
          .map((batch) => ({
            id: batch.id,
            status: batch.status,
            closeRequestedAt: batch.closeRequestedAt,
            thresholdReachedAt: batch.thresholdReachedAt,
            progressPublicAt: batch.progressPublicAt,
            currentTerms: { cutoffAt: batch.terms.cutoffAt, targetCapitalMinor: batch.terms.targetCapitalMinor },
          }));
      },
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        const hit = batches.filter((batch) => matches(batch, where));
        for (const batch of hit) Object.assign(batch, data);
        return { count: hit.length };
      },
    },
    organisation: {
      updateMany: async ({ where }: { where: { id: string; slugLockedAt: null } }) => {
        if (slugLocked.has(where.id)) return { count: 0 };
        slugLocked.add(where.id);
        return { count: 1 };
      },
    },
    outboxEvent: {
      create: async ({ data }: { data: FakeEvent }) => {
        events.push(data);
        return data;
      },
      count: async ({ where }: { where: { aggregateId: string; eventType: string; payload: { path: string[]; equals: unknown } } }) =>
        events.filter(
          (event) =>
            event.aggregateId === where.aggregateId &&
            event.eventType === where.eventType &&
            event.payload[where.payload.path[0]!] === where.payload.equals,
        ).length,
      findMany: async ({ where }: { where: { aggregateId: string; eventType: string } }) =>
        events.filter((event) => event.aggregateId === where.aggregateId && event.eventType === where.eventType).map((event) => ({ payload: event.payload })),
    },
    $queryRaw: async (strings: TemplateStringsArray) => {
      if (strings.join('?').includes('FOR UPDATE')) return [];
      return Object.entries(totals).map(([batchId, total]) => ({ batch_id: batchId, capital: total.capital, buyers: BigInt(total.buyers) }));
    },
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn(client),
  };
  return { db: client as unknown as BatchScheduleDb, events, slugLocked, totals };
}

function batch(overrides: Partial<Omit<FakeBatch, 'terms'>> & { terms?: Partial<FakeBatch['terms']> } = {}): FakeBatch {
  const { terms, ...rest } = overrides;
  return {
    id: randomUUID(),
    organisationId: randomUUID(),
    status: 'LIVE',
    openedAt: at(-24 * HOUR),
    closeRequestedAt: null,
    thresholdReachedAt: null,
    progressPublicAt: null,
    ...rest,
    terms: { status: 'PUBLISHED', opensAt: at(-24 * HOUR), cutoffAt: at(20 * 24 * HOUR), targetCapitalMinor: 1_000_000n, ...terms },
  };
}

const ofType = (events: FakeEvent[], type: string) => events.filter((event) => event.eventType === type);

describe('batch-schedule planner', () => {
  it('schedules cutoff reminders at T-48h and T-6h only', () => {
    const cutoff = at(100 * HOUR);
    expect(cutoffRemindersDue(cutoff, at(51 * HOUR))).toBe(0);
    expect(cutoffRemindersDue(cutoff, at(52 * HOUR))).toBe(1);
    expect(cutoffRemindersDue(cutoff, at(93 * HOUR))).toBe(1);
    expect(cutoffRemindersDue(cutoff, at(94 * HOUR))).toBe(2);
    expect(cutoffRemindersDue(cutoff, at(100 * HOUR))).toBe(0);
    expect(cutoffRemindersDue(cutoff, at(101 * HOUR))).toBe(0);
  });

  it('rounds percent down and announces only the highest newly crossed milestone', () => {
    expect(percentOfTarget(249_999n, 1_000_000n)).toBe(24);
    expect(percentOfTarget(1_500_000n, 1_000_000n)).toBe(150);
    expect(percentOfTarget(10n, 0n)).toBe(0);
    expect(nextMilestone(240_000n, 1_000_000n, null)).toBeNull();
    expect(nextMilestone(600_000n, 1_000_000n, null)).toBe(50);
    expect(nextMilestone(600_000n, 1_000_000n, 50)).toBeNull();
    expect(nextMilestone(910_000n, 1_000_000n, 50)).toBe(90);
    expect(nextMilestone(2_000_000n, 1_000_000n, 90)).toBe(100);
    expect(nextMilestone(2_000_000n, 1_000_000n, 100)).toBeNull();
  });
});

describe('batch-schedule tick', () => {
  it('opens due SCHEDULED batches once, locks the brand slug and leaves future ones alone', async () => {
    const due = batch({ status: 'SCHEDULED', openedAt: null, terms: { opensAt: at(-HOUR) } });
    const future = batch({ status: 'SCHEDULED', openedAt: null, terms: { opensAt: at(HOUR) } });
    const draftTerms = batch({ status: 'SCHEDULED', openedAt: null, terms: { opensAt: at(-HOUR), status: 'DRAFT' } });
    const fake = fakeDb([due, future, draftTerms]);

    const first = await runBatchScheduleTick(fake.db, NOW);
    expect(first.opened).toEqual([due.id]);
    expect(due).toMatchObject({ status: 'LIVE', openedAt: NOW });
    expect(future.status).toBe('SCHEDULED');
    expect(draftTerms.status).toBe('SCHEDULED');
    expect(fake.slugLocked.has(due.organisationId)).toBe(true);
    expect(ofType(fake.events, 'batch.opened')).toEqual([
      { eventType: 'batch.opened', aggregateType: 'Batch', aggregateId: due.id, payload: { batchId: due.id } },
    ]);

    const second = await runBatchScheduleTick(fake.db, at(60_000));
    expect(second.opened).toEqual([]);
    expect(ofType(fake.events, 'batch.opened')).toHaveLength(1);
  });

  it('sends each cutoff reminder once, at T-48h and T-6h, and none after an early close', async () => {
    const live = batch({ terms: { cutoffAt: at(47 * HOUR) } });
    const closing = batch({ closeRequestedAt: at(-HOUR), terms: { cutoffAt: at(47 * HOUR) } });
    const fake = fakeDb([live, closing], { [live.id]: { capital: 420_000n, buyers: 12 } });

    await runBatchScheduleTick(fake.db, NOW);
    await runBatchScheduleTick(fake.db, at(60_000));
    let reminders = ofType(fake.events, 'batch.cutoff_approaching');
    expect(reminders).toHaveLength(1);
    expect(reminders[0]?.payload).toEqual({ batchId: live.id, cutoffAt: live.terms.cutoffAt.toISOString(), pct: 42 });

    await runBatchScheduleTick(fake.db, at(42 * HOUR));
    await runBatchScheduleTick(fake.db, at(43 * HOUR));
    reminders = ofType(fake.events, 'batch.cutoff_approaching');
    expect(reminders).toHaveLength(2);
    expect(reminders.every((event) => event.aggregateId === live.id)).toBe(true);
  });

  it('re-arms reminders when the cutoff is extended', async () => {
    const live = batch({ terms: { cutoffAt: at(5 * HOUR) } });
    const fake = fakeDb([live]);
    await runBatchScheduleTick(fake.db, NOW);
    expect(ofType(fake.events, 'batch.cutoff_approaching')).toHaveLength(1);
    live.terms.cutoffAt = at(7 * 24 * HOUR + 5 * HOUR);
    await runBatchScheduleTick(fake.db, at(7 * 24 * HOUR - 40 * HOUR));
    expect(ofType(fake.events, 'batch.cutoff_approaching')).toHaveLength(2);
  });

  it('announces milestones once, stamps the threshold and public progress', async () => {
    const live = batch();
    const fake = fakeDb([live], { [live.id]: { capital: 120_000n, buyers: 3 } });

    const first = await runBatchScheduleTick(fake.db, NOW);
    expect(first.milestones).toEqual([]);
    expect(first.progressPublic).toEqual([live.id]);
    expect(live.progressPublicAt).toEqual(NOW);

    fake.totals[live.id] = { capital: 560_000n, buyers: 14 };
    await runBatchScheduleTick(fake.db, at(HOUR));
    await runBatchScheduleTick(fake.db, at(2 * HOUR));
    expect(ofType(fake.events, 'batch.progress_milestone').map((event) => event.payload.pct)).toEqual([50]);
    expect(live.progressPublicAt).toEqual(NOW);

    fake.totals[live.id] = { capital: 1_000_000n, buyers: 30 };
    const funded = await runBatchScheduleTick(fake.db, at(3 * HOUR));
    expect(funded.thresholdReached).toEqual([live.id]);
    expect(live.thresholdReachedAt).toEqual(at(3 * HOUR));
    await runBatchScheduleTick(fake.db, at(4 * HOUR));
    expect(ofType(fake.events, 'batch.progress_milestone').map((event) => event.payload)).toEqual([
      { batchId: live.id, pct: 50, committedCapitalMinor: 560_000 },
      { batchId: live.id, pct: 100, committedCapitalMinor: 1_000_000 },
    ]);
    expect(ofType(fake.events, 'batch.threshold_reached')).toHaveLength(1);
  });

  it('handles SUM results that come back as Decimal (Postgres numeric)', async () => {
    const live = batch();
    const fake = fakeDb([live], { [live.id]: { capital: new Prisma.Decimal('1000000'), buyers: 30 } });

    const result = await runBatchScheduleTick(fake.db, NOW);
    expect(result.thresholdReached).toEqual([live.id]);
    expect(ofType(fake.events, 'batch.progress_milestone').map((event) => event.payload)).toEqual([
      { batchId: live.id, pct: 100, committedCapitalMinor: 1_000_000 },
    ]);
  });

  it('makes progress public at 10 buyers even below 10 % of the goal', async () => {
    const live = batch();
    const quiet = batch();
    const fake = fakeDb([live, quiet], { [live.id]: { capital: 20_000n, buyers: 10 }, [quiet.id]: { capital: 20_000n, buyers: 9 } });
    const result = await createBatchScheduleProcessor({ db: fake.db, now: () => NOW })();
    expect(result.progressPublic).toEqual([live.id]);
    expect(quiet.progressPublicAt).toBeNull();
  });
});

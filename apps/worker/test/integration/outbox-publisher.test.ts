import { randomBytes, randomUUID } from 'node:crypto';

import { workerEnvSchema } from '@hunchlabs/config';
import { createPrismaClient, type Prisma } from '@hunchlabs/database';
import { MockNotificationAdapter, MockPaymentProvider } from '@hunchlabs/money';
import { type Job, Queue, QueueEvents, Worker } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createMoneyEventsProcessor } from '../../src/jobs/money-events/processor.js';
import { createWorkerMoneyContext } from '../../src/money/context.js';
import { OutboxPublisher, type OutboxQueue } from '../../src/outbox/outbox-publisher.js';
import { type OutboxJobData, WORKER_QUEUES } from '../../src/queues.js';
import { redisConnectionFromUrl } from '../../src/redis.js';

const PREFIX = process.env.REDIS_KEY_PREFIX ?? 'hl-money-test';
const connection = redisConnectionFromUrl(process.env.REDIS_URL ?? 'redis://localhost:6379');
const db = createPrismaClient(process.env.TEST_DATABASE_URL);
const QUEUES: string[] = [WORKER_QUEUES.MONEY_EVENTS, WORKER_QUEUES.NOTIFICATION_DISPATCH, WORKER_QUEUES.TEAM_INVITATION_EMAIL];
const queues = new Map(QUEUES.map((name) => [name, new Queue<OutboxJobData>(name, { connection, prefix: PREFIX })]));
const queue = (name: string) => queues.get(name) as Queue<OutboxJobData>;

const publisher = (overrides: Partial<ConstructorParameters<typeof OutboxPublisher>[0]> = {}) =>
  new OutboxPublisher({ db, connection, prefix: PREFIX, batchSize: 500, ...overrides });

async function outboxRow(eventType: string, payload: Prisma.InputJsonObject, aggregateType = 'Test') {
  return db.outboxEvent.create({ data: { aggregateType, aggregateId: randomUUID(), eventType, payload } });
}

/** Other suites share the test database: drain until our rows are published (or a pass is empty). */
async function publishAll(p: OutboxPublisher, ids: string[]): Promise<string[]> {
  const published: string[] = [];
  for (let i = 0; i < 20; i += 1) {
    const result = await p.publishOnce();
    published.push(...result.published);
    const pending = await db.outboxEvent.count({ where: { id: { in: ids }, publishedAt: null } });
    if (pending === 0 || result.claimed === 0) break;
  }
  return published;
}

beforeAll(async () => {
  await Promise.all([...queues.values()].map((q) => q.obliterate({ force: true })));
});

afterAll(async () => {
  await Promise.all([...queues.values()].map((q) => q.obliterate({ force: true }).then(() => q.close())));
  await db.$disconnect();
});

describe('outbox publisher → BullMQ (Postgres + Redis, prefix hl-money-test)', () => {
  it('turns a committed outbox row into one job on its queue, keyed by the outbox id', async () => {
    const mfa = await outboxRow('user.mfa_removed', { userId: randomUUID() }, 'User');
    const invite = await outboxRow('invitation.created', { invitationId: randomUUID(), organisationId: randomUUID() }, 'Invitation');
    const unrouted = await outboxRow('batch.opened', { batchId: randomUUID() }, 'Batch');
    const p = publisher();
    await publishAll(p, [mfa.id, invite.id, unrouted.id]);

    const job = await queue(WORKER_QUEUES.MONEY_EVENTS).getJob(mfa.id);
    expect(job?.name).toBe('user.mfa_removed');
    expect(job?.data).toEqual({ eventId: mfa.id, eventType: 'user.mfa_removed' });
    expect(job?.opts.attempts).toBe(12);
    expect((await queue(WORKER_QUEUES.TEAM_INVITATION_EMAIL).getJob(invite.id))?.data.eventType).toBe('invitation.created');
    for (const name of QUEUES) expect(await queue(name).getJob(unrouted.id)).toBeUndefined();

    const rows = await db.outboxEvent.findMany({ where: { id: { in: [mfa.id, invite.id, unrouted.id] } } });
    expect(rows.every((row) => row.publishedAt !== null && row.lastError === null)).toBe(true);

    // Crash after enqueue, before published_at: the re-publication is a BullMQ no-op.
    await db.outboxEvent.update({ where: { id: mfa.id }, data: { publishedAt: null } });
    await publishAll(p, [mfa.id]);
    const jobs = await queue(WORKER_QUEUES.MONEY_EVENTS).getJobs(['waiting', 'delayed', 'active', 'completed', 'failed']);
    expect(jobs.filter((j) => j.data.eventId === mfa.id)).toHaveLength(1);
    await p.close();
  });

  it('never lets two publishers take the same row (FOR UPDATE SKIP LOCKED)', async () => {
    const rows = await Promise.all(Array.from({ length: 30 }, () => outboxRow('preorder.confirmed', { preorderId: randomUUID() }, 'Preorder')));
    const ids = new Set(rows.map((r) => r.id));
    const a = publisher({ batchSize: 7 });
    const b = publisher({ batchSize: 7 });
    const seen: string[] = [];
    for (let i = 0; i < 30; i += 1) {
      const [ra, rb] = await Promise.all([a.publishOnce(), b.publishOnce()]);
      seen.push(...ra.published, ...rb.published);
      if ((await db.outboxEvent.count({ where: { id: { in: [...ids] }, publishedAt: null } })) === 0) break;
    }
    const ours = seen.filter((id) => ids.has(id));
    expect(ours).toHaveLength(30);
    expect(new Set(ours).size).toBe(30);
    for (const row of rows) expect((await queue(WORKER_QUEUES.NOTIFICATION_DISPATCH).getJob(row.id))?.data.eventId).toBe(row.id);
    await Promise.all([a.close(), b.close()]);
  });

  it('records failed enqueues, backs the row off, then publishes it', async () => {
    // Make sure nothing else is pending so this row is the first one claimed.
    await publishAll(publisher(), []);
    const row = await outboxRow('batch.cancelled', { batchId: randomUUID(), committedCapitalMinor: 0, preorderCount: 0 }, 'Batch');
    let clock = Date.now();
    let failing = true;
    const real = new Queue<OutboxJobData>(WORKER_QUEUES.MONEY_EVENTS, { connection, prefix: PREFIX });
    const flaky: OutboxQueue = {
      add: (name, data, opts) => (failing ? Promise.reject(new Error('redis unavailable')) : real.add(name, data, opts)),
      close: () => real.close(),
    };
    const p = publisher({ queueFactory: () => flaky, now: () => clock });

    expect(await p.publishOnce()).toMatchObject({ failed: 1, published: [] });
    let stored = await db.outboxEvent.findUniqueOrThrow({ where: { id: row.id } });
    expect(stored).toMatchObject({ publishedAt: null, attemptCount: 1, lastError: 'redis unavailable' });

    failing = false;
    expect((await p.publishOnce()).published).not.toContain(row.id); // still backing off (2 s)
    clock += 2_001;
    expect((await p.publishOnce()).published).toContain(row.id);
    stored = await db.outboxEvent.findUniqueOrThrow({ where: { id: row.id } });
    expect(stored.publishedAt).not.toBeNull();
    expect(stored.lastError).toBeNull();
    expect((await queue(WORKER_QUEUES.MONEY_EVENTS).getJob(row.id))?.data.eventId).toBe(row.id);
    await p.close();
  });

  it('delivers user.mfa_removed end-to-end: the money worker holds payout-account changes for 72 h', async () => {
    const s = randomBytes(4).toString('hex');
    const owner = await db.user.create({ data: { id: randomUUID(), authSubjectId: randomUUID(), emailNormalized: `owner-${s}@example.test` } });
    const org = await db.organisation.create({ data: { displayName: `Org ${s}`, slug: `org-${s}`, createdById: owner.id } });
    await db.membership.create({ data: { organisationId: org.id, userId: owner.id, role: 'OWNER' } });
    const account = await db.payoutAccount.create({
      data: { organisationId: org.id, accountHolderName: 'Org', accountNumberEnc: new Uint8Array(randomBytes(40)), accountLast4: '1234', ifsc: 'HDFC0001234', status: 'VERIFIED', isPrimary: true, createdById: owner.id },
    });
    const row = await outboxRow('user.mfa_removed', { userId: owner.id }, 'User');
    await publishAll(publisher(), [row.id]);

    const env = workerEnvSchema.parse({ DATABASE_URL: process.env.TEST_DATABASE_URL, ENCRYPTION_KEY: 'test-encryption-key-test-encryption-key', NODE_ENV: 'test' });
    const ctx = createWorkerMoneyContext(env, {
      db,
      provider: new MockPaymentProvider({ keyId: 'k', keySecret: 'mock-secret', webhookSecret: 'mock-webhook' }),
      notifier: new MockNotificationAdapter(),
      logger: { info: () => undefined, warn: () => undefined, error: () => undefined },
    });
    const events = new QueueEvents(WORKER_QUEUES.MONEY_EVENTS, { connection, prefix: PREFIX });
    await events.waitUntilReady();
    const worker = new Worker<OutboxJobData>(WORKER_QUEUES.MONEY_EVENTS, createMoneyEventsProcessor(ctx), { connection, prefix: PREFIX });
    try {
      const job = (await queue(WORKER_QUEUES.MONEY_EVENTS).getJob(row.id)) as Job<OutboxJobData>;
      expect(await job.waitUntilFinished(events, 30_000)).toBe('HELD:1');
    } finally {
      await worker.close();
      await events.close();
    }
    const held = await db.payoutAccount.findUniqueOrThrow({ where: { id: account.id } });
    expect(held.coolingOffUntil?.getTime()).toBe(row.occurredAt.getTime() + 72 * 3_600_000);
    const audit = await db.auditLog.findFirst({ where: { organisationId: org.id, action: 'payout.mfa_reset_hold' } });
    expect(audit?.metadata).toMatchObject({ userId: owner.id, eventId: row.id });
  });
});

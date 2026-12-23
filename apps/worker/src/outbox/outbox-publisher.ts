import { prisma } from '@hunchlabs/database';

/**
 * Transactional outbox publisher skeleton (v1.1 Section 21.6).
 * Reads unpublished rows from `outbox_events` and dispatches them to BullMQ queues.
 */
export async function pollOutboxBatch(batchSize = 50): Promise<number> {
  const pending = await prisma.outboxEvent.findMany({
    where: { publishedAt: null },
    orderBy: { occurredAt: 'asc' },
    take: batchSize,
  });

  // Enqueue to BullMQ and mark publishedAt inside a safe idempotent flow.
  return pending.length;
}

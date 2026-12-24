import type { Prisma } from '@hunchlabs/database';

import type { MoneyTx } from './db.js';

/** Actor id used for system-scoped idempotency records (consumers keyed by event id). */
export const SYSTEM_ACTOR_ID = '00000000-0000-0000-0000-000000000000';

/**
 * Exactly-once marker for event consumers: inserts (actorId, operation, key) and returns false if
 * it already exists. Run it inside the consumer's transaction so the marker commits with the
 * effect (a crash rolls both back and the retry re-runs cleanly).
 */
export async function claimOnce(
  tx: MoneyTx,
  input: { actorId?: string; operation: string; key: string; ttlDays?: number; now: Date; response?: Prisma.InputJsonValue },
): Promise<boolean> {
  const actorId = input.actorId ?? SYSTEM_ACTOR_ID;
  const existing = await tx.idempotencyRecord.findUnique({
    where: { actorId_operation_key: { actorId, operation: input.operation, key: input.key } },
    select: { id: true },
  });
  if (existing) return false;
  // A concurrent duplicate fails on the unique index and aborts its transaction; the job retry
  // then sees the marker and skips.
  await tx.idempotencyRecord.create({
      data: {
        actorId,
        operation: input.operation.slice(0, 128),
        key: input.key.slice(0, 128),
        requestHash: 'consumer',
        statusCode: 200,
        responseBody: input.response ?? {},
        expiresAt: new Date(input.now.getTime() + (input.ttlDays ?? 400) * 86_400_000),
      },
    });
  return true;
}

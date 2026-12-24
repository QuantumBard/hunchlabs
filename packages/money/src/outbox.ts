import {
  COMMERCE_EVENT_AGGREGATE,
  type CommerceEventPayload,
  type CommerceEventType,
  parseCommerceEventPayload,
} from '@hunchlabs/contracts';
import type { Prisma } from '@hunchlabs/database';

import type { MoneyTx } from './db.js';

/**
 * Transactional outbox append (same semantics as the API's OutboxService): always inside the
 * caller's transaction, payload validated against the strict contract schema so a stray PII field
 * throws before anything is written.
 */
export async function appendOutbox<T extends CommerceEventType>(
  tx: MoneyTx,
  event: { eventType: T; aggregateId: string; payload: CommerceEventPayload<T>; traceId?: string },
): Promise<{ eventId: string }> {
  const payload = parseCommerceEventPayload(event.eventType, event.payload);
  const row = await tx.outboxEvent.create({
    data: {
      eventType: event.eventType,
      aggregateType: COMMERCE_EVENT_AGGREGATE[event.eventType],
      aggregateId: event.aggregateId,
      payload: payload as Prisma.InputJsonValue,
      ...(event.traceId ? { traceId: event.traceId } : {}),
    },
    select: { id: true },
  });
  return { eventId: row.id };
}

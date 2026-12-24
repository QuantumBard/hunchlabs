import { Injectable } from '@nestjs/common';
import {
  COMMERCE_EVENT_AGGREGATE,
  IDENTITY_EVENT_AGGREGATE,
  type OutboxEventPayload,
  type OutboxEventType,
  parseOutboxEventPayload,
} from '@hunchlabs/contracts';
import type { Prisma } from '@hunchlabs/database';

import type { PrismaTx } from '../prisma/prisma.service';

const AGGREGATES: Readonly<Record<OutboxEventType, string>> = { ...IDENTITY_EVENT_AGGREGATE, ...COMMERCE_EVENT_AGGREGATE };

export interface AppendOutboxEvent<T extends OutboxEventType> {
  eventType: T;
  aggregateId: string;
  payload: OutboxEventPayload<T>;
  aggregateType?: string;
  traceId?: string;
}

/**
 * Transactional outbox (Plan 02 §14.1). Always call with the caller's transaction client so the
 * event commits atomically with the state change. Payloads are validated against the strict
 * contract schema, so a stray PII field throws before anything is written.
 */
@Injectable()
export class OutboxService {
  async append<T extends OutboxEventType>(tx: PrismaTx, event: AppendOutboxEvent<T>): Promise<{ eventId: string }> {
    const payload = parseOutboxEventPayload(event.eventType, event.payload);
    const row = await tx.outboxEvent.create({
      data: {
        eventType: event.eventType,
        aggregateType: event.aggregateType ?? AGGREGATES[event.eventType],
        aggregateId: event.aggregateId,
        payload: payload as Prisma.InputJsonValue,
        ...(event.traceId ? { traceId: event.traceId } : {}),
      },
      select: { id: true },
    });
    return { eventId: row.id };
  }
}

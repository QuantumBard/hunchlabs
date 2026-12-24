import { z } from 'zod';

import { isoDateTimeSchema, uuidSchema } from '../common/primitives.js';
import { COMMERCE_EVENT_PAYLOAD_SCHEMAS, COMMERCE_EVENT_TYPES } from './commerce.js';
import { IDENTITY_EVENT_PAYLOAD_SCHEMAS, IDENTITY_EVENT_TYPES } from './identity.js';

export * from './identity.js';

/**
 * Every outbox event type (identity, Plan 01 §15.4 + commerce, Plan 02 §14.2). Payloads carry
 * ids and amounts only; consumers are idempotent on `eventId`.
 */
export const OUTBOX_EVENT_TYPES = [...IDENTITY_EVENT_TYPES, ...COMMERCE_EVENT_TYPES] as const;
export const outboxEventTypeSchema = z.enum(OUTBOX_EVENT_TYPES);
export type OutboxEventType = z.infer<typeof outboxEventTypeSchema>;

export const OUTBOX_EVENT_PAYLOAD_SCHEMAS = {
  ...IDENTITY_EVENT_PAYLOAD_SCHEMAS,
  ...COMMERCE_EVENT_PAYLOAD_SCHEMAS,
} as const;
export type OutboxEventPayloadSchemas = typeof OUTBOX_EVENT_PAYLOAD_SCHEMAS;
export type OutboxEventPayload<T extends OutboxEventType> = z.infer<OutboxEventPayloadSchemas[T]>;

export function isOutboxEventType(value: string): value is OutboxEventType {
  return (OUTBOX_EVENT_TYPES as readonly string[]).includes(value);
}

/** Validates a payload for its event type; throws a ZodError on PII-looking extras or bad shapes. */
export function parseOutboxEventPayload<T extends OutboxEventType>(eventType: T, payload: unknown): OutboxEventPayload<T> {
  const schema: z.ZodTypeAny = OUTBOX_EVENT_PAYLOAD_SCHEMAS[eventType];
  return schema.parse(payload) as OutboxEventPayload<T>;
}

export const outboxEventEnvelopeSchema = z.object({
  eventId: uuidSchema,
  eventType: outboxEventTypeSchema,
  aggregateType: z.string().min(1),
  aggregateId: uuidSchema,
  occurredAt: isoDateTimeSchema,
  traceId: z.string().optional(),
  payload: z.record(z.unknown()),
});
export type OutboxEventEnvelope = z.infer<typeof outboxEventEnvelopeSchema>;

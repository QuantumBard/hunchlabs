import type { OutboxEventType } from '@hunchlabs/contracts';

/** Transactional outbox record (written in the same transaction as the state change). */
export interface OutboxRecordInput {
  eventType: OutboxEventType;
  aggregateType: string;
  aggregateId: string;
  /** Ids and amounts only — validated against `OUTBOX_EVENT_PAYLOAD_SCHEMAS` before insert. */
  payload: Record<string, unknown>;
  traceId?: string;
}

export interface OutboxPort {
  append(input: OutboxRecordInput): Promise<{ eventId: string }>;
}

export type AuditActorType = 'USER' | 'STAFF' | 'SYSTEM';

export interface AuditLogInput {
  actorId: string | null;
  actorType?: AuditActorType;
  organisationId: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  requestId: string;
  reason?: string;
  metadata?: Record<string, unknown>;
}

export interface AuditLogPort {
  record(input: AuditLogInput): Promise<void>;
}

export interface TransactionContext {
  outbox: OutboxPort;
  auditLogs: AuditLogPort;
}

export interface UnitOfWorkPort {
  runInTransaction<T>(fn: (tx: TransactionContext) => Promise<T>): Promise<T>;
}

export interface ClockPort {
  now(): Date;
}

export const systemClock: ClockPort = { now: () => new Date() };

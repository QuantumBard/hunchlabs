import type { AuditLogInput } from '@hunchlabs/application';
import type { Prisma } from '@hunchlabs/database';

import type { MoneyTx } from './db.js';

/** Who performed a money action; `requestId` ties API calls to logs, workers use a job id. */
export interface MoneyActor {
  userId: string | null;
  type: 'USER' | 'STAFF' | 'SYSTEM';
  requestId: string;
}

export const systemActor = (requestId: string): MoneyActor => ({ userId: null, type: 'SYSTEM', requestId });

/** Append-only audit row (trigger-enforced), written in the same transaction as the change. */
export async function recordAudit(tx: MoneyTx, input: AuditLogInput): Promise<void> {
  await tx.auditLog.create({
    data: {
      actorId: input.actorId,
      actorType: input.actorType ?? (input.actorId ? 'USER' : 'SYSTEM'),
      organisationId: input.organisationId,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      requestId: input.requestId,
      reason: input.reason ? input.reason.slice(0, 500) : null,
      metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
    },
  });
}

export async function audit(
  tx: MoneyTx,
  actor: MoneyActor,
  entry: { organisationId: string | null; action: string; resourceType: string; resourceId: string; reason?: string; metadata?: Record<string, unknown> },
): Promise<void> {
  await recordAudit(tx, {
    actorId: actor.userId,
    actorType: actor.type,
    organisationId: entry.organisationId,
    action: entry.action,
    resourceType: entry.resourceType,
    resourceId: entry.resourceId,
    requestId: actor.requestId,
    ...(entry.reason ? { reason: entry.reason } : {}),
    ...(entry.metadata ? { metadata: entry.metadata } : {}),
  });
}

import { Injectable } from '@nestjs/common';
import type { AuditLogInput } from '@hunchlabs/application';
import type { Prisma } from '@hunchlabs/database';

import type { PrismaTx } from '../prisma/prisma.service';

/** Append-only audit log (trigger-enforced). Write inside the same transaction as the change. */
@Injectable()
export class AuditService {
  async record(tx: PrismaTx, input: AuditLogInput): Promise<void> {
    await tx.auditLog.create({
      data: {
        actorId: input.actorId,
        actorType: input.actorType ?? (input.actorId ? 'USER' : 'SYSTEM'),
        organisationId: input.organisationId,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        requestId: input.requestId,
        reason: input.reason ?? null,
        metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });
  }
}

import { Injectable } from '@nestjs/common';

import { AuditService } from '../../../infrastructure/platform/audit.service';
import { OutboxService } from '../../../infrastructure/platform/outbox.service';
import type { PrismaTx } from '../../../infrastructure/prisma/prisma.service';

export interface AddOwnerOptions {
  requestId: string;
  /** Staff creating a pilot organisation on the seller's behalf (Plan 01 X-17); defaults to the owner. */
  actorId?: string;
}

/**
 * Membership writes other modules need (Plan 01 §15.1). Always takes the caller's transaction:
 * e.g. the seller module creates the organisation and its first OWNER atomically.
 */
@Injectable()
export class MembershipService {
  constructor(
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
  ) {}

  async addOwner(tx: PrismaTx, organisationId: string, userId: string, options: AddOwnerOptions): Promise<{ membershipId: string }> {
    const membership = await tx.membership.create({
      data: { organisationId, userId, role: 'OWNER', status: 'ACTIVE', joinedAt: new Date() },
      select: { id: true },
    });
    await this.outbox.append(tx, {
      eventType: 'membership.created',
      aggregateId: membership.id,
      payload: { membershipId: membership.id, organisationId, userId, role: 'OWNER' },
    });
    await this.audit.record(tx, {
      actorId: options.actorId ?? userId,
      actorType: options.actorId && options.actorId !== userId ? 'STAFF' : 'USER',
      organisationId,
      action: 'membership.created',
      resourceType: 'Membership',
      resourceId: membership.id,
      requestId: options.requestId,
      metadata: { role: 'OWNER', userId },
    });
    return { membershipId: membership.id };
  }
}

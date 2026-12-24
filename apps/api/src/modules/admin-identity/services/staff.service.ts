import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { AuthenticatedActor } from '@hunchlabs/auth';
import {
  type DecideStaffApprovalInput,
  type GrantPlatformRoleInput,
  type GrantPlatformRoleResultDto,
  normaliseEmail,
  type PageInfo,
  type PlatformRole,
  type PlatformRoleAssignmentDto,
  type RevokePlatformRoleInput,
  STAFF_APPROVAL_TTL_HOURS,
  type StaffApprovalListQuery,
  type StaffApprovalRequestDto,
  type StaffMemberDto,
} from '@hunchlabs/contracts';

import { ApiException, notFound } from '../../../common/errors/api.exception';
import { AuditService } from '../../../infrastructure/platform/audit.service';
import { PrismaService, type PrismaTx } from '../../../infrastructure/prisma/prisma.service';
import { ADMIN_AUDIT_ACTIONS, ROLE_ASSIGNMENT_RESOURCE_TYPE, STAFF_APPROVAL_STORE, USER_RESOURCE_TYPE } from '../admin-identity.constants';
import { approvalRefusal, effectiveStatus, grantNeedsApproval, rejectionOutcome } from '../domain/maker-checker';
import { maskName } from '../domain/masking';
import type { ApprovalRecord, StaffApprovalStore } from '../infrastructure/approval.store';
import { labelIds, refusalException, toApprovalDto } from './approval-view';
import { StaffDirectory } from './staff-directory.service';

const conflict = (message: string, details?: Record<string, unknown>) => new ApiException(HttpStatus.CONFLICT, 'CONFLICT', message, details);
const selfChange = () => new ApiException(HttpStatus.FORBIDDEN, 'MAKER_CHECKER_VIOLATION', 'You cannot change your own staff roles.');

/**
 * Staff management (`admin.staff:manage` ⬆, Plan 01 §5.4/§7.3). SUPER_ADMIN grants are
 * maker-checker: the grant becomes a pending request that a different SUPER_ADMIN approves.
 */
@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly directory: StaffDirectory,
    @Inject(STAFF_APPROVAL_STORE) private readonly approvals: StaffApprovalStore,
  ) {}

  async list(actor: AuthenticatedActor, requestId: string): Promise<StaffMemberDto[]> {
    const users = await this.prisma.user.findMany({
      where: { platformRoles: { some: { revokedAt: null } } },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        name: true,
        emailNormalized: true,
        status: true,
        lastSeenAt: true,
        platformRoles: { where: { revokedAt: null }, orderBy: { grantedAt: 'asc' } },
      },
    });
    const labels = await this.directory.labels(
      this.prisma,
      users.flatMap((user) => user.platformRoles.map((assignment) => assignment.grantedById)),
    );
    await this.recordAccess(actor, ADMIN_AUDIT_ACTIONS.STAFF_LISTED, requestId, { resultCount: users.length });
    return users.map((user) => ({
      userId: user.id,
      email: user.emailNormalized,
      nameMasked: maskName(user.name),
      status: user.status,
      onStaffDomain: this.directory.isStaffEmail(user.emailNormalized),
      roles: user.platformRoles.map((assignment) => this.toAssignmentDto(assignment, labels)),
      lastSeenAt: user.lastSeenAt?.toISOString() ?? null,
    }));
  }

  async grant(actor: AuthenticatedActor, input: GrantPlatformRoleInput, requestId: string): Promise<{ status: HttpStatus; result: GrantPlatformRoleResultDto }> {
    const target = await this.resolveTarget(this.prisma, input);
    if (target.id === actor.userId) throw selfChange();

    if (grantNeedsApproval(input.role)) {
      const request = await this.prisma.$transaction(async (tx) => {
        await this.approvals.lock(tx, `grant:${target.id}:${input.role}`);
        await this.assertGrantable(tx, target.id, input.role);
        const now = new Date();
        await this.approvals.expireStale(tx, { kind: 'PLATFORM_ROLE_GRANT', targetUserId: target.id }, now, requestId);
        return this.approvals.create(tx, {
          kind: 'PLATFORM_ROLE_GRANT',
          targetUserId: target.id,
          payload: { role: input.role },
          reason: input.reason,
          requestedById: actor.userId,
          expiresAt: new Date(now.getTime() + STAFF_APPROVAL_TTL_HOURS * 3_600_000),
          requestId,
        });
      });
      return { status: HttpStatus.ACCEPTED, result: { outcome: 'PENDING_APPROVAL', request: await this.approvalDto(request) } };
    }

    const assignment = await this.prisma.$transaction(async (tx) => {
      await this.approvals.lock(tx, `grant:${target.id}:${input.role}`);
      await this.assertGrantable(tx, target.id, input.role);
      return this.createAssignment(tx, { userId: target.id, role: input.role, grantedById: actor.userId, reason: input.reason, requestId });
    });
    const labels = await this.directory.labels(this.prisma, [assignment.grantedById]);
    return { status: HttpStatus.CREATED, result: { outcome: 'GRANTED', userId: target.id, assignment: this.toAssignmentDto(assignment, labels) } };
  }

  async listGrantRequests(
    actor: AuthenticatedActor,
    query: StaffApprovalListQuery,
    requestId: string,
  ): Promise<{ data: StaffApprovalRequestDto[]; page: PageInfo }> {
    const now = new Date();
    const { records, nextCursor } = await this.approvals.list(
      this.prisma,
      { kind: 'PLATFORM_ROLE_GRANT', status: query.status, limit: query.limit, cursor: query.cursor },
      now,
    );
    await this.recordAccess(actor, ADMIN_AUDIT_ACTIONS.APPROVALS_LISTED, requestId, { kind: 'PLATFORM_ROLE_GRANT', resultCount: records.length });
    const labels = await this.directory.labels(this.prisma, labelIds(records));
    return {
      data: records.map((record) => toApprovalDto(record, labels, now)),
      page: { nextCursor, hasMore: nextCursor !== null, limit: query.limit },
    };
  }

  /** Second SUPER_ADMIN approves (≠ requester, ≠ target). */
  async approveGrant(actor: AuthenticatedActor, approvalId: string, input: DecideStaffApprovalInput, requestId: string): Promise<StaffApprovalRequestDto> {
    const decided = await this.prisma.$transaction(async (tx) => {
      const record = await this.loadGrantRequest(tx, approvalId);
      const refusal = approvalRefusal({ ...record, status: effectiveStatus(record.status, record.expiresAt, new Date()) }, actor);
      if (refusal) throw refusalException(refusal);
      const role = record.payload.role!;
      await this.approvals.lock(tx, `grant:${record.targetUserId}:${role}`);
      await this.assertGrantable(tx, record.targetUserId, role);
      const result = await this.approvals.decide(tx, record, { status: 'APPROVED', decidedById: actor.userId, reason: input.reason, requestId });
      await this.createAssignment(tx, {
        userId: record.targetUserId,
        role,
        grantedById: actor.userId,
        reason: record.reason,
        requestId,
        metadata: { approvalRequestId: record.id, requestedById: record.requestedById },
      });
      return result;
    });
    return this.approvalDto(decided);
  }

  /** Any SUPER_ADMIN may reject; the requester's own rejection is recorded as CANCELLED. */
  async rejectGrant(actor: AuthenticatedActor, approvalId: string, input: DecideStaffApprovalInput, requestId: string): Promise<StaffApprovalRequestDto> {
    const decided = await this.prisma.$transaction(async (tx) => {
      const record = await this.loadGrantRequest(tx, approvalId);
      const outcome = rejectionOutcome({ ...record, status: effectiveStatus(record.status, record.expiresAt, new Date()) }, actor);
      if (typeof outcome !== 'string') throw refusalException(outcome);
      return this.approvals.decide(tx, record, { status: outcome, decidedById: actor.userId, reason: input.reason, requestId });
    });
    return this.approvalDto(decided);
  }

  async revoke(actor: AuthenticatedActor, userId: string, role: PlatformRole, input: RevokePlatformRoleInput, requestId: string): Promise<{ userId: string; role: PlatformRole; revokedAt: string }> {
    if (userId === actor.userId) throw selfChange();
    return this.prisma.$transaction(async (tx) => {
      await this.approvals.lock(tx, `grant:${userId}:${role}`);
      const assignment = await tx.platformRoleAssignment.findFirst({ where: { userId, role, revokedAt: null } });
      if (!assignment) throw notFound('This person does not hold that role.');
      if (role === 'SUPER_ADMIN') {
        await this.approvals.lock(tx, 'super-admin-count');
        const others = await tx.platformRoleAssignment.count({
          where: { role: 'SUPER_ADMIN', revokedAt: null, userId: { not: userId }, user: { status: 'ACTIVE' } },
        });
        if (others === 0) throw conflict('This is the last active SUPER_ADMIN; grant another before revoking it.');
      }
      const revokedAt = new Date();
      await tx.platformRoleAssignment.update({ where: { id: assignment.id }, data: { revokedAt, revokedById: actor.userId } });
      await this.audit.record(tx, {
        actorId: actor.userId,
        actorType: 'STAFF',
        organisationId: null,
        action: ADMIN_AUDIT_ACTIONS.ROLE_REVOKED,
        resourceType: USER_RESOURCE_TYPE,
        resourceId: userId,
        requestId,
        reason: input.reason,
        metadata: { role, assignmentId: assignment.id },
      });
      return { userId, role, revokedAt: revokedAt.toISOString() };
    });
  }

  // ---------- internals ----------

  private async resolveTarget(db: PrismaTx, input: GrantPlatformRoleInput): Promise<{ id: string }> {
    const user = await db.user.findFirst({
      where: input.userId ? { id: input.userId } : { emailNormalized: normaliseEmail(input.email!) },
      select: { id: true },
    });
    if (!user) throw notFound('No account with that id or e-mail. The person must sign in to the admin console once first.');
    return user;
  }

  /** Target is active, on a staff Workspace domain, and does not hold the role yet. */
  private async assertGrantable(db: PrismaTx, userId: string, role: PlatformRole): Promise<void> {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { status: true, emailNormalized: true, platformRoles: { where: { revokedAt: null, role }, select: { id: true } } },
    });
    if (!user) throw notFound('No account with that id.');
    if (user.status !== 'ACTIVE') {
      throw new ApiException(HttpStatus.CONFLICT, 'INVALID_STATE_TRANSITION', `Staff roles need an active account (this one is ${user.status}).`);
    }
    if (!this.directory.isStaffEmail(user.emailNormalized)) {
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, 'SEMANTIC_VALIDATION_ERROR', 'Staff roles can only go to accounts on a HunchLabs Workspace domain.', {
        allowedDomains: this.directory.domains,
      });
    }
    if (user.platformRoles.length > 0) throw conflict('This person already holds that role.');
  }

  private async createAssignment(
    tx: PrismaTx,
    input: { userId: string; role: PlatformRole; grantedById: string; reason: string; requestId: string; metadata?: Record<string, unknown> },
  ) {
    const assignment = await tx.platformRoleAssignment.create({
      data: { userId: input.userId, role: input.role, grantedById: input.grantedById, reason: input.reason.slice(0, 300) },
    });
    await this.audit.record(tx, {
      actorId: input.grantedById,
      actorType: 'STAFF',
      organisationId: null,
      action: ADMIN_AUDIT_ACTIONS.ROLE_GRANTED,
      resourceType: USER_RESOURCE_TYPE,
      resourceId: input.userId,
      requestId: input.requestId,
      reason: input.reason,
      metadata: { role: input.role, assignmentId: assignment.id, ...(input.metadata ?? {}) },
    });
    await this.audit.record(tx, {
      actorId: input.grantedById,
      actorType: 'STAFF',
      organisationId: null,
      action: ADMIN_AUDIT_ACTIONS.ROLE_GRANTED,
      resourceType: ROLE_ASSIGNMENT_RESOURCE_TYPE,
      resourceId: assignment.id,
      requestId: input.requestId,
      reason: input.reason,
      metadata: { role: input.role, userId: input.userId },
    });
    return assignment;
  }

  /** Row-locked for the decision transaction. */
  private async loadGrantRequest(tx: PrismaTx, approvalId: string): Promise<ApprovalRecord> {
    const record = await this.approvals.getForUpdate(tx, approvalId);
    if (!record || record.kind !== 'PLATFORM_ROLE_GRANT' || !record.payload.role) throw notFound('No staff grant request with that id.');
    return record;
  }

  private async approvalDto(record: ApprovalRecord): Promise<StaffApprovalRequestDto> {
    const labels = await this.directory.labels(this.prisma, labelIds([record]));
    return toApprovalDto(record, labels, new Date());
  }

  private toAssignmentDto(
    assignment: { id: string; role: string; grantedAt: Date; grantedById: string; reason: string | null },
    labels: Map<string, string>,
  ): PlatformRoleAssignmentDto {
    return {
      id: assignment.id,
      role: assignment.role as PlatformRole,
      grantedAt: assignment.grantedAt.toISOString(),
      grantedById: assignment.grantedById,
      grantedByLabel: labels.get(assignment.grantedById) ?? 'Unknown',
      reason: assignment.reason,
    };
  }

  private async recordAccess(actor: AuthenticatedActor, action: string, requestId: string, metadata: Record<string, unknown>): Promise<void> {
    await this.audit.record(this.prisma, {
      actorId: actor.userId,
      actorType: 'STAFF',
      organisationId: null,
      action,
      resourceType: 'StaffDirectory',
      resourceId: '*',
      requestId,
      metadata,
    });
  }
}

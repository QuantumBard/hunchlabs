import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  type AuthenticatedActor,
  canManageMemberRole,
  hasTenantPermission,
  isStepUpSatisfied,
  nowEpochSeconds,
  type TenantContext,
} from '@hunchlabs/auth';
import type { ApiEnv } from '@hunchlabs/config';
import {
  type InvitableOrganisationRole,
  ORGANISATION_ROLE_LABELS,
  type OrganisationRole,
  type OwnershipTransferredDto,
  type StepUpRequiredDetails,
  type TeamMemberDto,
  type TeamMemberListDto,
} from '@hunchlabs/contracts';

import { ApiException, forbidden, notFound, unauthorized } from '../../../common/errors/api.exception';
import { API_ENV } from '../../../config/api-config.module';
import { AuditService } from '../../../infrastructure/platform/audit.service';
import { OutboxService } from '../../../infrastructure/platform/outbox.service';
import { PrismaService, type PrismaTx } from '../../../infrastructure/prisma/prisma.service';
import { assignableRoles, maskEmail, removalVerdict, roleChangeVerdict } from './team-rules';

const ROLE_ORDER: Readonly<Record<OrganisationRole, number>> = { OWNER: 0, ADMIN: 1, MANAGER: 2, OPERATIONS: 3, VIEWER: 4 };

type MemberRow = {
  id: string;
  userId: string;
  role: string;
  status: string;
  joinedAt: Date | null;
  user: { name: string | null; emailNormalized: string | null };
};

/** Members, role changes, removal and ownership transfer (Plan 01 §5.3, §5.4, T15). */
@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    @Inject(API_ENV) private readonly env: Pick<ApiEnv, 'STEP_UP_MAX_AGE_SEC'>,
  ) {}

  async list(tenant: TenantContext): Promise<TeamMemberListDto> {
    const rows = await this.prisma.membership.findMany({
      where: { organisationId: tenant.organisationId, status: { in: ['ACTIVE', 'SUSPENDED'] } },
      select: { id: true, userId: true, role: true, status: true, joinedAt: true, user: { select: { name: true, emailNormalized: true } } },
    });
    const members = rows
      .map((row) => this.toDto(row, tenant))
      .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || (a.joinedAt ?? '').localeCompare(b.joinedAt ?? ''));
    return {
      members,
      viewer: {
        membershipId: tenant.membershipId,
        role: tenant.role,
        permissions: [...tenant.permissions],
        canManageMembers: hasTenantPermission(tenant, 'member:manage'),
        assignableRoles: assignableRoles(tenant.role),
        canTransferOwnership: hasTenantPermission(tenant, 'workspace:transfer_ownership'),
      },
    };
  }

  async changeRole(
    tenant: TenantContext,
    actor: AuthenticatedActor,
    membershipId: string,
    newRole: InvitableOrganisationRole,
    requestId: string,
  ): Promise<TeamMemberDto> {
    if (!hasTenantPermission(tenant, 'member:manage')) {
      throw forbidden('PERMISSION_DENIED', 'Your role does not allow this action.', { required: ['member:manage'], role: tenant.role });
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const member = await this.lockMember(tx, tenant.organisationId, membershipId);
      const previousRole = member.role as OrganisationRole;
      const verdict = roleChangeVerdict({ actorRole: tenant.role, actorUserId: actor.userId, targetUserId: member.userId, targetRole: previousRole, newRole });
      if (verdict === 'self') throw new ApiException(HttpStatus.CONFLICT, 'CONFLICT', 'You cannot change your own role.', { reason: 'own_role' });
      if (verdict === 'forbidden') {
        throw forbidden('PERMISSION_DENIED', 'Your role cannot make this change.', { role: tenant.role, targetRole: previousRole, newRole });
      }
      if (verdict === 'unchanged') return member;

      const row = await tx.membership.update({
        where: { id: member.id },
        data: { role: newRole },
        select: { id: true, userId: true, role: true, status: true, joinedAt: true, user: { select: { name: true, emailNormalized: true } } },
      });
      await this.outbox.append(tx, {
        eventType: 'membership.role_changed',
        aggregateId: member.id,
        payload: { membershipId: member.id, organisationId: tenant.organisationId, userId: member.userId, role: newRole, previousRole },
      });
      await this.audit.record(tx, {
        actorId: actor.userId,
        organisationId: tenant.organisationId,
        action: 'membership.role_changed',
        resourceType: 'Membership',
        resourceId: member.id,
        requestId,
        metadata: { role: newRole, previousRole, userId: member.userId },
      });
      return row;
    });
    return this.toDto(updated, tenant);
  }

  /**
   * Remove a member, or leave (target = self). Removing an OWNER/ADMIN membership needs step-up
   * (`REMOVE_PRIVILEGED_MEMBER`); the last OWNER must transfer ownership before leaving.
   */
  async remove(tenant: TenantContext, actor: AuthenticatedActor, membershipId: string, requestId: string): Promise<{ membershipId: string; removed: true }> {
    await this.prisma.$transaction(async (tx) => {
      const member = await this.lockMember(tx, tenant.organisationId, membershipId);
      const targetRole = member.role as OrganisationRole;
      const activeOwnerCount =
        targetRole === 'OWNER' ? await tx.membership.count({ where: { organisationId: tenant.organisationId, role: 'OWNER', status: 'ACTIVE' } }) : 0;
      const verdict = removalVerdict({ actorRole: tenant.role, actorUserId: actor.userId, targetUserId: member.userId, targetRole, activeOwnerCount });

      if (verdict === 'last_owner') {
        throw new ApiException(HttpStatus.CONFLICT, 'CONFLICT', 'Transfer ownership to another member before you leave this workspace.', {
          reason: 'last_owner',
        });
      }
      if (verdict === 'forbidden') {
        throw forbidden('PERMISSION_DENIED', 'Your role cannot remove this member.', { role: tenant.role, targetRole });
      }
      if (verdict === 'remove_with_step_up' && !isStepUpSatisfied(actor, nowEpochSeconds(), this.env.STEP_UP_MAX_AGE_SEC)) {
        const details: StepUpRequiredDetails = { requiredAal: 'aal2', maxAgeSec: this.env.STEP_UP_MAX_AGE_SEC };
        throw unauthorized('STEP_UP_REQUIRED', 'Confirm with your authenticator app to continue.', { ...details, action: 'REMOVE_PRIVILEGED_MEMBER' });
      }

      const now = new Date();
      await tx.membership.update({ where: { id: member.id }, data: { status: 'REMOVED', removedAt: now, removedById: actor.userId } });
      await this.outbox.append(tx, {
        eventType: 'membership.removed',
        aggregateId: member.id,
        payload: { membershipId: member.id, organisationId: tenant.organisationId, userId: member.userId, role: targetRole },
      });
      await this.audit.record(tx, {
        actorId: actor.userId,
        organisationId: tenant.organisationId,
        action: verdict === 'leave' ? 'membership.left' : 'membership.removed',
        resourceType: 'Membership',
        resourceId: member.id,
        requestId,
        metadata: { role: targetRole, userId: member.userId, stepUp: verdict === 'remove_with_step_up' },
      });
    });
    return { membershipId, removed: true };
  }

  /** OWNER → another ACTIVE member; the previous owner becomes ADMIN (route requires step-up). */
  async transferOwnership(tenant: TenantContext, actor: AuthenticatedActor, toMembershipId: string, requestId: string): Promise<OwnershipTransferredDto> {
    if (tenant.role !== 'OWNER') throw forbidden('PERMISSION_DENIED', 'Only the owner can transfer ownership.', { role: tenant.role });
    return this.prisma.$transaction(async (tx) => {
      const target = await this.lockMember(tx, tenant.organisationId, toMembershipId);
      const current = await this.lockMember(tx, tenant.organisationId, tenant.membershipId);
      if (target.id === current.id) {
        throw new ApiException(HttpStatus.CONFLICT, 'CONFLICT', 'You already own this workspace.', { reason: 'same_member' });
      }
      if (target.status !== 'ACTIVE') {
        throw new ApiException(HttpStatus.CONFLICT, 'CONFLICT', 'Ownership can only go to an active member.', { reason: 'member_not_active' });
      }
      const targetUser = await tx.user.findUnique({ where: { id: target.userId }, select: { status: true, emailVerifiedAt: true } });
      if (!targetUser || targetUser.status !== 'ACTIVE' || !targetUser.emailVerifiedAt) {
        throw new ApiException(HttpStatus.CONFLICT, 'CONFLICT', 'The new owner needs an active account with a verified email.', {
          reason: 'target_not_eligible',
        });
      }

      const targetPreviousRole = target.role as OrganisationRole;
      await tx.membership.update({ where: { id: target.id }, data: { role: 'OWNER' } });
      await tx.membership.update({ where: { id: current.id }, data: { role: 'ADMIN' } });

      await this.outbox.append(tx, {
        eventType: 'organisation.ownership_transferred',
        aggregateId: tenant.organisationId,
        payload: { organisationId: tenant.organisationId, fromUserId: current.userId, toUserId: target.userId },
      });
      await this.outbox.append(tx, {
        eventType: 'membership.role_changed',
        aggregateId: target.id,
        payload: { membershipId: target.id, organisationId: tenant.organisationId, userId: target.userId, role: 'OWNER', previousRole: targetPreviousRole },
      });
      await this.outbox.append(tx, {
        eventType: 'membership.role_changed',
        aggregateId: current.id,
        payload: { membershipId: current.id, organisationId: tenant.organisationId, userId: current.userId, role: 'ADMIN', previousRole: 'OWNER' },
      });
      await this.audit.record(tx, {
        actorId: actor.userId,
        organisationId: tenant.organisationId,
        action: 'organisation.ownership_transferred',
        resourceType: 'Organisation',
        resourceId: tenant.organisationId,
        requestId,
        metadata: { fromUserId: current.userId, toUserId: target.userId, toMembershipId: target.id, targetPreviousRole },
      });
      return { organisationId: tenant.organisationId, newOwnerMembershipId: target.id, previousOwnerMembershipId: current.id };
    });
  }

  /** Row lock on the membership (scoped to the organisation; other orgs' ids read as 404). */
  private async lockMember(tx: PrismaTx, organisationId: string, membershipId: string): Promise<MemberRow> {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM memberships
      WHERE id = ${membershipId}::uuid AND organisation_id = ${organisationId}::uuid AND status <> 'REMOVED'
      FOR UPDATE`;
    if (locked.length === 0) throw notFound('Member not found.');
    return tx.membership.findUniqueOrThrow({
      where: { id: membershipId },
      select: { id: true, userId: true, role: true, status: true, joinedAt: true, user: { select: { name: true, emailNormalized: true } } },
    });
  }

  private toDto(row: MemberRow, tenant: TenantContext): TeamMemberDto {
    const role = row.role as OrganisationRole;
    const isCurrentUser = row.userId === tenant.userId;
    return {
      membershipId: row.id,
      userId: row.userId,
      name: row.user.name,
      emailMasked: maskEmail(row.user.emailNormalized),
      role,
      roleLabel: ORGANISATION_ROLE_LABELS[role],
      status: row.status as TeamMemberDto['status'],
      joinedAt: row.joinedAt?.toISOString() ?? null,
      isCurrentUser,
      manageable: !isCurrentUser && canManageMemberRole(tenant.role, role),
    };
  }
}

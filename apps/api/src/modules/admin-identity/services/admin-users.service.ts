import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { AuthenticatedActor } from '@hunchlabs/auth';
import {
  type AdminUserDetailDto,
  type AdminUserSearchQuery,
  type AdminUserSummaryDto,
  normaliseEmail,
  normaliseIndianMobile,
  type PageInfo,
  type PlatformRole,
  type ReactivateUserInput,
  type RevealedUserPiiDto,
  type RevealUserPiiInput,
  type SuspendUserInput,
} from '@hunchlabs/contracts';
import type { Prisma } from '@hunchlabs/database';

import { ApiException, notFound } from '../../../common/errors/api.exception';
import { AuditService } from '../../../infrastructure/platform/audit.service';
import { OutboxService } from '../../../infrastructure/platform/outbox.service';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { ADMIN_AUDIT_ACTIONS, AUTH_ADMIN_PORT, USER_RESOURCE_TYPE } from '../admin-identity.constants';
import { maskEmail, maskName, maskPhone } from '../domain/masking';
import type { AuthAdminPort } from '../infrastructure/auth-admin.port';
import { AdminAuditService } from './admin-audit.service';
import { StaffDirectory } from './staff-directory.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SearchKind = 'none' | 'id' | 'email' | 'phone' | 'name';

/** How a staff search string is interpreted. Contacts match exactly (no fishing by prefix). */
export function classifyUserQuery(q: string | undefined): { kind: SearchKind; where: Prisma.UserWhereInput } {
  const value = q?.trim();
  if (!value) return { kind: 'none', where: {} };
  if (UUID.test(value)) return { kind: 'id', where: { id: value.toLowerCase() } };
  if (value.includes('@')) return { kind: 'email', where: { emailNormalized: normaliseEmail(value) } };
  if (/^[+\d][\d\s\-().]{5,}$/.test(value)) {
    const phone = normaliseIndianMobile(value) ?? value.replace(/[\s\-().]/g, '');
    return { kind: 'phone', where: { phoneE164: phone } };
  }
  return { kind: 'name', where: { name: { contains: value, mode: 'insensitive' } } };
}

const SUMMARY_SELECT = {
  id: true,
  name: true,
  emailNormalized: true,
  phoneE164: true,
  status: true,
  createdAt: true,
  lastSeenAt: true,
  platformRoles: { where: { revokedAt: null }, select: { role: true } },
} as const satisfies Prisma.UserSelect;

type SummaryRow = Prisma.UserGetPayload<{ select: typeof SUMMARY_SELECT }>;

function toSummary(user: SummaryRow): AdminUserSummaryDto {
  return {
    id: user.id,
    nameMasked: maskName(user.name),
    emailMasked: maskEmail(user.emailNormalized),
    phoneMasked: maskPhone(user.phoneE164),
    status: user.status,
    platformRoles: user.platformRoles.map((assignment) => assignment.role as PlatformRole),
    createdAt: user.createdAt.toISOString(),
    lastSeenAt: user.lastSeenAt?.toISOString() ?? null,
  };
}

const conflict = (message: string, details?: Record<string, unknown>) =>
  new ApiException(HttpStatus.CONFLICT, 'INVALID_STATE_TRANSITION', message, details);

/** `/v1/admin/users*` (Plan 01 §5.4, T16): masked lookup, audited PII reveal, suspend/reactivate. */
@Injectable()
export class AdminUsersService {
  private readonly logger = new Logger('AdminUsersService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly auditView: AdminAuditService,
    private readonly directory: StaffDirectory,
    @Inject(AUTH_ADMIN_PORT) private readonly authAdmin: AuthAdminPort,
  ) {}

  async search(actor: AuthenticatedActor, query: AdminUserSearchQuery, requestId: string): Promise<{ data: AdminUserSummaryDto[]; page: PageInfo }> {
    const { kind, where } = classifyUserQuery(query.q);
    const rows = await this.prisma.user.findMany({
      where: {
        ...where,
        ...(query.status ? { status: query.status } : {}),
        ...(query.staffOnly ? { platformRoles: { some: { revokedAt: null } } } : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      ...(query.cursor && UUID.test(query.cursor) ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      select: SUMMARY_SELECT,
    });
    const hasMore = rows.length > query.limit;
    const page = rows.slice(0, query.limit);
    await this.audit.record(this.prisma, {
      actorId: actor.userId,
      actorType: 'STAFF',
      organisationId: null,
      action: ADMIN_AUDIT_ACTIONS.USERS_SEARCHED,
      resourceType: USER_RESOURCE_TYPE,
      resourceId: '*',
      requestId,
      // The query itself may be a phone or e-mail: record only how it was interpreted.
      metadata: { queryKind: kind, status: query.status ?? null, staffOnly: query.staffOnly ?? false, resultCount: page.length },
    });
    return {
      data: page.map(toSummary),
      page: { nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null, hasMore, limit: query.limit },
    };
  }

  async detail(actor: AuthenticatedActor, userId: string, requestId: string): Promise<AdminUserDetailDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        ...SUMMARY_SELECT,
        emailVerifiedAt: true,
        phoneVerifiedAt: true,
        signupMethod: true,
        primaryIntent: true,
        suspendedAt: true,
        suspendedReason: true,
        identities: { select: { provider: true, createdAt: true, lastSignInAt: true }, orderBy: { createdAt: 'asc' } },
        memberships: {
          select: { id: true, organisationId: true, role: true, status: true, organisation: { select: { displayName: true } } },
          orderBy: { createdAt: 'asc' },
        },
        _count: { select: { preorders: true, grievances: true } },
      },
    });
    if (!user) throw notFound('No user with that id.');

    const assignments = await this.prisma.platformRoleAssignment.findMany({
      where: { userId, revokedAt: null },
      orderBy: { grantedAt: 'asc' },
    });
    const labels = await this.directory.labels(
      this.prisma,
      assignments.map((assignment) => assignment.grantedById),
    );
    const history = await this.auditView.history(this.prisma, USER_RESOURCE_TYPE, userId, 25);

    await this.audit.record(this.prisma, {
      actorId: actor.userId,
      actorType: 'STAFF',
      organisationId: null,
      action: ADMIN_AUDIT_ACTIONS.USER_VIEWED,
      resourceType: USER_RESOURCE_TYPE,
      resourceId: userId,
      requestId,
    });

    return {
      ...toSummary(user),
      emailVerified: user.emailVerifiedAt !== null,
      phoneVerified: user.phoneVerifiedAt !== null,
      signupMethod: user.signupMethod,
      primaryIntent: user.primaryIntent,
      suspendedAt: user.suspendedAt?.toISOString() ?? null,
      suspendedReason: user.suspendedReason,
      identities: user.identities.map((identity) => ({
        provider: identity.provider,
        createdAt: identity.createdAt.toISOString(),
        lastSignInAt: identity.lastSignInAt?.toISOString() ?? null,
      })),
      memberships: user.memberships.map((membership) => ({
        membershipId: membership.id,
        organisationId: membership.organisationId,
        organisationName: membership.organisation.displayName,
        role: membership.role,
        status: membership.status,
      })),
      roleAssignments: assignments.map((assignment) => ({
        id: assignment.id,
        role: assignment.role as PlatformRole,
        grantedAt: assignment.grantedAt.toISOString(),
        grantedById: assignment.grantedById,
        grantedByLabel: labels.get(assignment.grantedById) ?? 'Unknown',
        reason: assignment.reason,
      })),
      counts: { preorders: user._count.preorders, grievances: user._count.grievances },
      history,
    };
  }

  /** ⬆ `admin.user:pii_reveal`: the reason is stored with the reveal. */
  async revealPii(actor: AuthenticatedActor, userId: string, input: RevealUserPiiInput, requestId: string): Promise<RevealedUserPiiDto> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, emailNormalized: true, phoneE164: true } });
    if (!user) throw notFound('No user with that id.');
    const fields = [...new Set(input.fields)];
    await this.audit.record(this.prisma, {
      actorId: actor.userId,
      actorType: 'STAFF',
      organisationId: null,
      action: ADMIN_AUDIT_ACTIONS.USER_PII_REVEALED,
      resourceType: USER_RESOURCE_TYPE,
      resourceId: userId,
      requestId,
      reason: input.reason,
      metadata: { fields },
    });
    return {
      userId,
      ...(fields.includes('name') ? { name: user.name } : {}),
      ...(fields.includes('email') ? { email: user.emailNormalized } : {}),
      ...(fields.includes('phone') ? { phone: user.phoneE164 } : {}),
      revealedAt: new Date().toISOString(),
    };
  }

  /** ⬆ `admin.user:suspend`. Takes effect at once (status is checked on every request). */
  async suspend(actor: AuthenticatedActor, userId: string, input: SuspendUserInput, requestId: string): Promise<AdminUserSummaryDto> {
    if (userId === actor.userId) {
      throw new ApiException(HttpStatus.FORBIDDEN, 'MAKER_CHECKER_VIOLATION', 'You cannot suspend your own account.');
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { status: true, platformRoles: { where: { revokedAt: null }, select: { role: true } } },
      });
      if (!user) throw notFound('No user with that id.');
      if (user.status !== 'ACTIVE') throw conflict(`Only an active account can be suspended (this one is ${user.status}).`, { status: user.status });
      if (user.platformRoles.some((assignment) => assignment.role === 'SUPER_ADMIN')) {
        const others = await tx.platformRoleAssignment.count({
          where: { role: 'SUPER_ADMIN', revokedAt: null, userId: { not: userId }, user: { status: 'ACTIVE' } },
        });
        if (others === 0) throw conflict('This is the last active SUPER_ADMIN; grant another before suspending it.');
      }
      const row = await tx.user.update({
        where: { id: userId },
        data: { status: 'SUSPENDED', suspendedAt: new Date(), suspendedReason: input.reason },
        select: SUMMARY_SELECT,
      });
      await this.audit.record(tx, {
        actorId: actor.userId,
        actorType: 'STAFF',
        organisationId: null,
        action: ADMIN_AUDIT_ACTIONS.USER_SUSPENDED,
        resourceType: USER_RESOURCE_TYPE,
        resourceId: userId,
        requestId,
        reason: input.reason,
        metadata: { previousStatus: user.status },
      });
      await this.outbox.append(tx, { eventType: 'user.suspended', aggregateId: userId, payload: { userId, byStaffId: actor.userId } });
      return row;
    });
    await this.authAdmin.banUser(userId).catch((error: Error) => this.logger.error(`Ban after suspension failed for ${userId}: ${error.message}`));
    return toSummary(updated);
  }

  /** ⬆ `admin.user:suspend`. */
  async reactivate(actor: AuthenticatedActor, userId: string, input: ReactivateUserInput, requestId: string): Promise<AdminUserSummaryDto> {
    if (userId === actor.userId) {
      throw new ApiException(HttpStatus.FORBIDDEN, 'MAKER_CHECKER_VIOLATION', 'You cannot reactivate your own account.');
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId }, select: { status: true } });
      if (!user) throw notFound('No user with that id.');
      if (user.status !== 'SUSPENDED') throw conflict(`Only a suspended account can be reactivated (this one is ${user.status}).`, { status: user.status });
      const row = await tx.user.update({
        where: { id: userId },
        data: { status: 'ACTIVE', suspendedAt: null, suspendedReason: null },
        select: SUMMARY_SELECT,
      });
      await this.audit.record(tx, {
        actorId: actor.userId,
        actorType: 'STAFF',
        organisationId: null,
        action: ADMIN_AUDIT_ACTIONS.USER_REACTIVATED,
        resourceType: USER_RESOURCE_TYPE,
        resourceId: userId,
        requestId,
        reason: input.reason,
      });
      await this.outbox.append(tx, { eventType: 'user.reactivated', aggregateId: userId, payload: { userId, byStaffId: actor.userId } });
      return row;
    });
    await this.authAdmin.unbanUser(userId).catch((error: Error) => this.logger.error(`Unban after reactivation failed for ${userId}: ${error.message}`));
    return toSummary(updated);
  }
}

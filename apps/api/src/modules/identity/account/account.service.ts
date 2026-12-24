import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { ErasureBlockerRegistry } from '@hunchlabs/application';
import { type AuthenticatedActor, newestAuthTimestamp } from '@hunchlabs/auth';
import type {
  AccountDeletionStatusDto,
  AuthIdentityListDto,
  AuthSessionListDto,
  ContactChangeAllowanceDto,
  DataPrincipalRequestDto,
  DataPrincipalRequestListDto,
  ErasureBlockerDto,
  RequestAccountDeletionInput,
} from '@hunchlabs/contracts';
import type { DataPrincipalRequest, Prisma } from '@hunchlabs/database';

import { AuditService } from '../../../infrastructure/platform/audit.service';
import { OutboxService } from '../../../infrastructure/platform/outbox.service';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import type { AuthFactsSource } from '../auth-facts/auth-facts';
import { AUTH_SNAPSHOT_READER, ERASURE_BLOCKER_REGISTRY } from '../identity.tokens';
import type { VerifiedAccessToken } from '../jwt/supabase-jwt.verifier';

const DAY_MS = 86_400_000;
/** DPDP statutory response window for data-principal requests. */
const RESPONSE_DAYS = 90;
/** Cancel window between a deletion request and erasure (Plan 01 §8.2). */
const DELETION_GRACE_DAYS = 14;
/** Phone changes per rolling 30 days (Plan 01 §4.2). */
const PHONE_CHANGES_PER_30_DAYS = 2;
const OPEN_STATUSES = ['RECEIVED', 'PENDING_BLOCKERS', 'IN_PROGRESS'] as const;
/** Identity's own erasure blocker: owners must hand over their workspaces first. */
export const WORKSPACE_OWNERSHIP_BLOCKER = 'identity.workspace_ownership';

type SessionRow = {
  id: string;
  created_at: Date | null;
  refreshed_at: Date | null;
  not_after: Date | null;
  aal: string | null;
  user_agent: string | null;
  ip: string | null;
};

export interface RequestContext {
  requestId: string;
  userAgent: string | null;
  ip: string | null;
}

/**
 * `/v1/me/*` account endpoints (Plan 01 T14, §4.4, §8.2): sessions, identities, data-principal
 * requests (export, deletion) and the contact-change allowance. Credentials, MFA factors and
 * identity linking go from the browser to Supabase Auth directly.
 */
@Injectable()
export class AccountService implements OnModuleInit {
  private readonly logger = new Logger('AccountService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    @Inject(AUTH_SNAPSHOT_READER) private readonly facts: AuthFactsSource,
    @Inject(ERASURE_BLOCKER_REGISTRY) private readonly erasureBlockers: ErasureBlockerRegistry,
  ) {}

  onModuleInit(): void {
    if (this.erasureBlockers.names().includes(WORKSPACE_OWNERSHIP_BLOCKER)) return;
    this.erasureBlockers.register({
      name: WORKSPACE_OWNERSHIP_BLOCKER,
      blockersFor: async (userId) => {
        const owned = await this.prisma.membership.findMany({
          where: { userId, role: 'OWNER', status: 'ACTIVE', organisation: { status: { not: 'OFFBOARDED' } } },
          select: { organisation: { select: { displayName: true } } },
          take: 5,
        });
        return owned.map((membership) => ({
          code: 'WORKSPACE_OWNER',
          message: `Transfer ownership of ${membership.organisation.displayName} to another member first.`,
        }));
      },
    });
  }

  /** All sessions when `auth.sessions` is readable (hosted); otherwise just the current one. */
  async sessions(actor: AuthenticatedActor, token: VerifiedAccessToken, context: RequestContext): Promise<AuthSessionListDto> {
    if (this.facts.kind === 'supabase_db') {
      try {
        const rows = await this.prisma.$queryRaw<SessionRow[]>`
          SELECT id, created_at, refreshed_at, not_after, aal::text AS aal, user_agent, ip
          FROM identity_private.user_sessions(${actor.userId}::uuid)`;
        return {
          sessions: rows.map((row) => ({
            sessionId: row.id,
            current: row.id === token.sessionId,
            createdAt: row.created_at?.toISOString() ?? null,
            refreshedAt: row.refreshed_at?.toISOString() ?? null,
            notAfter: row.not_after?.toISOString() ?? null,
            userAgent: row.user_agent ? row.user_agent.slice(0, 300) : null,
            ipCoarse: coarseIp(row.ip),
            aal: toAal(row.aal),
          })),
          complete: true,
        };
      } catch (error) {
        this.logger.warn(`identity_private.user_sessions unavailable: ${(error as Error).message}`);
      }
    }
    const signedInAt = newestAuthTimestamp(token.amr);
    return {
      sessions: [
        {
          sessionId: token.sessionId ?? 'current',
          current: true,
          createdAt: signedInAt ? new Date(signedInAt * 1000).toISOString() : null,
          refreshedAt: new Date(token.issuedAt * 1000).toISOString(),
          notAfter: null,
          userAgent: context.userAgent ? context.userAgent.slice(0, 300) : null,
          ipCoarse: coarseIp(context.ip),
          aal: token.aal,
        },
      ],
      complete: false,
    };
  }

  async identities(token: VerifiedAccessToken): Promise<AuthIdentityListDto> {
    const snapshot = await this.facts.snapshot(token);
    const identities = (snapshot?.identities ?? []).map((identity) => ({
      provider: identity.provider,
      createdAt: identity.createdAt?.toISOString() ?? null,
      lastSignInAt: identity.lastSignInAt?.toISOString() ?? null,
    }));
    return { identities, canUnlink: identities.length >= 2 };
  }

  async dataRequests(userId: string): Promise<DataPrincipalRequestListDto> {
    const rows = await this.prisma.dataPrincipalRequest.findMany({ where: { userId }, orderBy: { receivedAt: 'desc' }, take: 50 });
    return { requests: rows.map(toRequestDto) };
  }

  /** Idempotent while an export is open; the export job e-mails a 24 h link (worker, deferred). */
  async requestExport(userId: string, context: RequestContext, now: Date = new Date()): Promise<DataPrincipalRequestDto> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`dpr:${userId}`}, 0))`;
      const open = await tx.dataPrincipalRequest.findFirst({ where: { userId, type: 'ACCESS', status: { in: [...OPEN_STATUSES] } } });
      if (open) return toRequestDto(open);
      const created = await tx.dataPrincipalRequest.create({
        data: { userId, type: 'ACCESS', status: 'RECEIVED', details: { channel: 'self_service' }, receivedAt: now, dueBy: new Date(now.getTime() + RESPONSE_DAYS * DAY_MS) },
      });
      await this.audit.record(tx, {
        actorId: userId,
        organisationId: null,
        action: 'data_request.export_requested',
        resourceType: 'DataPrincipalRequest',
        resourceId: created.id,
        requestId: context.requestId,
      });
      return toRequestDto(created);
    });
  }

  async deletionStatus(userId: string): Promise<AccountDeletionStatusDto> {
    const [request, user] = await Promise.all([
      this.prisma.dataPrincipalRequest.findFirst({ where: { userId, type: 'ERASURE', status: { in: [...OPEN_STATUSES] } }, orderBy: { receivedAt: 'desc' } }),
      this.prisma.user.findUnique({ where: { id: userId }, select: { deletionScheduledFor: true, status: true } }),
    ]);
    return this.toDeletionStatus(request, user?.status === 'PENDING_DELETION' ? (user.deletionScheduledFor ?? null) : null);
  }

  /**
   * Deletion request (route requires a recent sign-in). Blockers from every registered port keep it
   * PENDING_BLOCKERS with the account active; otherwise the account enters a 14-day cancel window.
   * Asking again re-checks blockers.
   */
  async requestDeletion(userId: string, input: RequestAccountDeletionInput, context: RequestContext, now: Date = new Date()): Promise<AccountDeletionStatusDto> {
    const blockers = await this.currentBlockers(userId);
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`dpr:${userId}`}, 0))`;
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { status: true, deletionScheduledFor: true } });
      const open = await tx.dataPrincipalRequest.findFirst({ where: { userId, type: 'ERASURE', status: { in: [...OPEN_STATUSES] } }, orderBy: { receivedAt: 'desc' } });
      if (open && open.status === 'IN_PROGRESS' && user.status === 'PENDING_DELETION') {
        return this.toDeletionStatus(open, user.deletionScheduledFor);
      }

      const details = { channel: 'self_service', ...(input.reason ? { reason: input.reason } : {}), blockers } as Prisma.InputJsonValue;
      if (blockers.length > 0) {
        const request = open
          ? await tx.dataPrincipalRequest.update({ where: { id: open.id }, data: { status: 'PENDING_BLOCKERS', details } })
          : await tx.dataPrincipalRequest.create({
              data: { userId, type: 'ERASURE', status: 'PENDING_BLOCKERS', details, receivedAt: now, dueBy: new Date(now.getTime() + RESPONSE_DAYS * DAY_MS) },
            });
        await this.audit.record(tx, {
          actorId: userId,
          organisationId: null,
          action: 'data_request.deletion_blocked',
          resourceType: 'DataPrincipalRequest',
          resourceId: request.id,
          requestId: context.requestId,
          metadata: { blockers: blockers.map((blocker) => blocker.code) },
        });
        return this.toDeletionStatus(request, null);
      }

      const scheduledFor = new Date(now.getTime() + DELETION_GRACE_DAYS * DAY_MS);
      const request = open
        ? await tx.dataPrincipalRequest.update({ where: { id: open.id }, data: { status: 'IN_PROGRESS', details } })
        : await tx.dataPrincipalRequest.create({
            data: { userId, type: 'ERASURE', status: 'IN_PROGRESS', details, receivedAt: now, dueBy: new Date(now.getTime() + RESPONSE_DAYS * DAY_MS) },
          });
      await tx.user.update({ where: { id: userId }, data: { status: 'PENDING_DELETION', deletionRequestedAt: now, deletionScheduledFor: scheduledFor } });
      await this.outbox.append(tx, { eventType: 'user.deletion_requested', aggregateId: userId, payload: { userId } });
      await this.audit.record(tx, {
        actorId: userId,
        organisationId: null,
        action: 'user.deletion_requested',
        resourceType: 'User',
        resourceId: userId,
        requestId: context.requestId,
        metadata: { requestId: request.id, scheduledFor: scheduledFor.toISOString() },
      });
      return this.toDeletionStatus(request, scheduledFor);
    });
  }

  /** Cancels an open deletion request (and the cancel window, if scheduled). Idempotent. */
  async cancelDeletion(userId: string, context: RequestContext, now: Date = new Date()): Promise<AccountDeletionStatusDto> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`dpr:${userId}`}, 0))`;
      const open = await tx.dataPrincipalRequest.findFirst({ where: { userId, type: 'ERASURE', status: { in: [...OPEN_STATUSES] } }, orderBy: { receivedAt: 'desc' } });
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { status: true } });
      if (!open && user.status !== 'PENDING_DELETION') return this.toDeletionStatus(null, null);

      const cancelled = open
        ? await tx.dataPrincipalRequest.update({ where: { id: open.id }, data: { status: 'CANCELLED', resolvedAt: now } })
        : null;
      if (user.status === 'PENDING_DELETION') {
        await tx.user.update({ where: { id: userId }, data: { status: 'ACTIVE', deletionRequestedAt: null, deletionScheduledFor: null } });
        await this.outbox.append(tx, { eventType: 'user.deletion_cancelled', aggregateId: userId, payload: { userId } });
      }
      await this.audit.record(tx, {
        actorId: userId,
        organisationId: null,
        action: 'user.deletion_cancelled',
        resourceType: 'User',
        resourceId: userId,
        requestId: context.requestId,
        metadata: { requestId: cancelled?.id ?? null },
      });
      return this.toDeletionStatus(null, null);
    });
  }

  /** Phone: 2 changes per rolling 30 days; email: unlimited (Supabase confirms both addresses). */
  async contactChangeAllowance(userId: string, field: 'email' | 'phone', now: Date = new Date()): Promise<ContactChangeAllowanceDto> {
    const since = new Date(now.getTime() - 30 * DAY_MS);
    const changes = await this.prisma.outboxEvent.findMany({
      where: {
        aggregateType: 'User',
        aggregateId: userId,
        eventType: 'user.contact_changed',
        occurredAt: { gte: since },
        payload: { path: ['field'], equals: field },
      },
      select: { occurredAt: true },
      orderBy: { occurredAt: 'desc' },
      take: 20,
    });
    if (field === 'email') return { field, allowed: true, changesLast30d: changes.length, limit: null, retryAfter: null };
    const allowed = changes.length < PHONE_CHANGES_PER_30_DAYS;
    const oldestCounted = changes[PHONE_CHANGES_PER_30_DAYS - 1];
    return {
      field,
      allowed,
      changesLast30d: changes.length,
      limit: PHONE_CHANGES_PER_30_DAYS,
      retryAfter: allowed || !oldestCounted ? null : new Date(oldestCounted.occurredAt.getTime() + 30 * DAY_MS).toISOString(),
    };
  }

  private async currentBlockers(userId: string): Promise<ErasureBlockerDto[]> {
    const blockers = await this.erasureBlockers.blockersFor(userId);
    return blockers.map((blocker) => ({
      code: blocker.code,
      message: blocker.message,
      source: blocker.source,
      until: blocker.until?.toISOString() ?? null,
    }));
  }

  private toDeletionStatus(request: DataPrincipalRequest | null, scheduledFor: Date | null): AccountDeletionStatusDto {
    const dto = request ? toRequestDto(request) : null;
    return {
      request: dto,
      blocked: dto?.status === 'PENDING_BLOCKERS' && dto.blockers.length > 0,
      scheduledFor: scheduledFor?.toISOString() ?? null,
    };
  }
}

function toRequestDto(row: DataPrincipalRequest): DataPrincipalRequestDto {
  const details = (row.details ?? {}) as { blockers?: unknown };
  const blockers = Array.isArray(details.blockers)
    ? details.blockers.filter(
        (blocker): blocker is ErasureBlockerDto =>
          typeof blocker === 'object' && blocker !== null && typeof (blocker as ErasureBlockerDto).code === 'string',
      )
    : [];
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    receivedAt: row.receivedAt.toISOString(),
    dueBy: row.dueBy.toISOString(),
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    blockers: row.status === 'PENDING_BLOCKERS' ? blockers.map((blocker) => ({ ...blocker, until: blocker.until ?? null })) : [],
  };
}

function toAal(value: string | null): 'aal1' | 'aal2' | null {
  if (value === 'aal1') return 'aal1';
  if (value === 'aal2' || value === 'aal3') return 'aal2';
  return null;
}

/** `203.0.113.x` / `2001:db8:85a3::/48`: enough to recognise a network, not a household. */
export function coarseIp(ip: string | null | undefined): string | null {
  if (!ip) return null;
  const value = ip.trim().replace(/^::ffff:/i, '');
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(value);
  if (v4) return `${v4[1]}.${v4[2]}.${v4[3]}.x`;
  if (value.includes(':')) {
    const groups = value.split('::')[0]!.split(':').filter(Boolean).slice(0, 3);
    return groups.length > 0 ? `${groups.join(':')}::/48` : null;
  }
  return null;
}

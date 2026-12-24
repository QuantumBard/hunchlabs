import { randomUUID } from 'node:crypto';

import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { type AuthenticatedActor, hasTenantPermission, type TenantContext } from '@hunchlabs/auth';
import { type ApiEnv, isHostedEnvironment } from '@hunchlabs/config';
import {
  type CreateInvitationInput,
  type InvitableOrganisationRole,
  type InvitationAcceptedDto,
  type InvitationPreviewDto,
  type InvitationSentDto,
  normaliseEmail,
  ORGANISATION_ROLE_LABELS,
  type OrganisationRole,
  type TeamInvitationDto,
  type TeamInvitationListDto,
} from '@hunchlabs/contracts';
import type { Invitation } from '@hunchlabs/database';

import { ApiException, forbidden, notFound } from '../../../common/errors/api.exception';
import { API_ENV } from '../../../config/api-config.module';
import { AuditService } from '../../../infrastructure/platform/audit.service';
import { OutboxService } from '../../../infrastructure/platform/outbox.service';
import { PrismaService, type PrismaTx } from '../../../infrastructure/prisma/prisma.service';
import { hashInvitationToken, InvitationTokens, isWellFormedInvitationToken } from './invitation-token';
import { canInvite, invitationStatus, maskEmail } from './team-rules';

const DAY_MS = 86_400_000;
const HISTORY_DAYS = 30;
/** Resends: at most one per minute and five links per invitation in total. */
const RESEND_COOLDOWN_SEC = 60;
const MAX_SENDS = 5;

type OpenInvitationState = 'accepted' | 'revoked' | 'expired';

/**
 * Team invitations (Plan 01 §5.3, T15). Tokens are never stored or emitted: the row keeps
 * `SHA-256(token)` and the worker re-derives the link from `(id, sendCount)` (see invitation-token).
 */
@Injectable()
export class InvitationsService {
  private readonly ttlMs: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    private readonly tokens: InvitationTokens,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {
    this.ttlMs = env.INVITATION_TTL_DAYS * DAY_MS;
  }

  async list(tenant: TenantContext, now: Date = new Date()): Promise<TeamInvitationListDto> {
    const rows = await this.prisma.invitation.findMany({
      where: {
        organisationId: tenant.organisationId,
        OR: [{ acceptedAt: null, revokedAt: null }, { createdAt: { gte: new Date(now.getTime() - HISTORY_DAYS * DAY_MS) } }],
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const dtos = rows.map((row) => this.toDto(row, tenant, now));
    const rank = (status: TeamInvitationDto['status']) => (status === 'PENDING' ? 0 : status === 'EXPIRED' ? 1 : 2);
    dtos.sort((a, b) => rank(a.status) - rank(b.status));
    return { invitations: dtos };
  }

  async create(tenant: TenantContext, actor: AuthenticatedActor, input: CreateInvitationInput, requestId: string, now: Date = new Date()): Promise<InvitationSentDto> {
    if (!canInvite(tenant.role, input.role)) {
      throw forbidden('PERMISSION_DENIED', `Your role cannot invite a ${ORGANISATION_ROLE_LABELS[input.role]}.`, {
        role: tenant.role,
        invitedRole: input.role,
      });
    }
    const email = normaliseEmail(input.email);
    const organisationId = tenant.organisationId;

    const { invitation, token } = await this.prisma.$transaction(async (tx) => {
      // One writer per organisation at a time keeps the daily cap and the "one open invitation" check exact.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`invitations:${organisationId}`}, 0))`;

      const since = new Date(now.getTime() - DAY_MS);
      const sentToday = await tx.invitation.count({ where: { organisationId, createdAt: { gt: since } } });
      if (sentToday >= this.env.INVITATIONS_PER_ORG_PER_DAY) {
        throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, 'RATE_LIMITED', 'This workspace has sent too many invitations today. Try again tomorrow.', {
          limit: this.env.INVITATIONS_PER_ORG_PER_DAY,
        });
      }

      const existingMember = await tx.membership.findFirst({
        where: { organisationId, status: { in: ['ACTIVE', 'SUSPENDED'] }, user: { emailNormalized: email } },
        select: { id: true },
      });
      if (existingMember) {
        throw new ApiException(HttpStatus.CONFLICT, 'CONFLICT', 'This person is already a member of the workspace.', { reason: 'already_member' });
      }

      const open = await tx.invitation.findFirst({ where: { organisationId, emailNormalized: email, acceptedAt: null, revokedAt: null } });
      if (open && open.expiresAt.getTime() > now.getTime()) {
        throw new ApiException(HttpStatus.CONFLICT, 'CONFLICT', 'An invitation to this address is already pending. Resend it instead.', {
          reason: 'pending_invitation',
          invitationId: open.id,
        });
      }
      if (open) await this.closeExpired(tx, open, now);

      const id = randomUUID();
      const issued = this.tokens.issue(id, 1);
      const created = await tx.invitation.create({
        data: {
          id,
          organisationId,
          emailNormalized: email,
          role: input.role,
          tokenHash: issued.tokenHash,
          invitedById: actor.userId,
          expiresAt: new Date(now.getTime() + this.ttlMs),
          lastSentAt: now,
          sendCount: 1,
          createdAt: now,
        },
      });
      await this.outbox.append(tx, {
        eventType: 'invitation.created',
        aggregateId: id,
        payload: { invitationId: id, organisationId, role: input.role },
      });
      await this.audit.record(tx, {
        actorId: actor.userId,
        organisationId,
        action: 'invitation.created',
        resourceType: 'Invitation',
        resourceId: id,
        requestId,
        metadata: { role: input.role, emailDomain: email.split('@')[1] ?? null },
      });
      return { invitation: created, token: issued.token };
    });

    return { invitation: this.toDto(invitation, tenant, now), devAcceptUrl: this.devAcceptUrl(token) };
  }

  /** Rotates the token (old link stops working), resets the expiry and queues a new e-mail. */
  async resend(tenant: TenantContext, actor: AuthenticatedActor, invitationId: string, requestId: string, now: Date = new Date()): Promise<InvitationSentDto> {
    const { invitation, token } = await this.prisma.$transaction(async (tx) => {
      const current = await this.lockInvitation(tx, tenant.organisationId, invitationId);
      this.assertCanManage(tenant, current.role as OrganisationRole);
      if (current.acceptedAt || current.revokedAt) {
        throw new ApiException(HttpStatus.CONFLICT, 'CONFLICT', 'This invitation is closed. Send a new invitation instead.', {
          status: invitationStatus(current, now),
        });
      }
      if (current.sendCount >= MAX_SENDS) {
        throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, 'RATE_LIMITED', 'This invitation was sent too many times. Revoke it and send a new one.', {
          limit: MAX_SENDS,
        });
      }
      const sinceLast = current.lastSentAt ? (now.getTime() - current.lastSentAt.getTime()) / 1000 : Number.POSITIVE_INFINITY;
      if (sinceLast < RESEND_COOLDOWN_SEC) {
        throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, 'RATE_LIMITED', 'Wait a minute before sending this invitation again.', {
          retryAfterSec: Math.ceil(RESEND_COOLDOWN_SEC - sinceLast),
        });
      }

      const sendCount = current.sendCount + 1;
      const issued = this.tokens.issue(current.id, sendCount);
      const updated = await tx.invitation.update({
        where: { id: current.id },
        data: { tokenHash: issued.tokenHash, sendCount, lastSentAt: now, expiresAt: new Date(now.getTime() + this.ttlMs) },
      });
      await this.outbox.append(tx, {
        eventType: 'invitation.resent',
        aggregateId: current.id,
        payload: { invitationId: current.id, organisationId: tenant.organisationId, role: current.role as InvitableOrganisationRole },
      });
      await this.audit.record(tx, {
        actorId: actor.userId,
        organisationId: tenant.organisationId,
        action: 'invitation.resent',
        resourceType: 'Invitation',
        resourceId: current.id,
        requestId,
        metadata: { sendCount },
      });
      return { invitation: updated, token: issued.token };
    });
    return { invitation: this.toDto(invitation, tenant, now), devAcceptUrl: this.devAcceptUrl(token) };
  }

  /** Idempotent for already-revoked invitations; accepted ones cannot be revoked (remove the member instead). */
  async revoke(tenant: TenantContext, actor: AuthenticatedActor, invitationId: string, requestId: string, now: Date = new Date()): Promise<TeamInvitationDto> {
    const invitation = await this.prisma.$transaction(async (tx) => {
      const current = await this.lockInvitation(tx, tenant.organisationId, invitationId);
      this.assertCanManage(tenant, current.role as OrganisationRole);
      if (current.acceptedAt) {
        throw new ApiException(HttpStatus.CONFLICT, 'CONFLICT', 'This invitation was already accepted. Remove the member instead.', { status: 'ACCEPTED' });
      }
      if (current.revokedAt) return current;
      const updated = await tx.invitation.update({ where: { id: current.id }, data: { revokedAt: now, revokedById: actor.userId } });
      await this.outbox.append(tx, {
        eventType: 'invitation.revoked',
        aggregateId: current.id,
        payload: { invitationId: current.id, organisationId: tenant.organisationId, role: current.role as InvitableOrganisationRole },
      });
      await this.audit.record(tx, {
        actorId: actor.userId,
        organisationId: tenant.organisationId,
        action: 'invitation.revoked',
        resourceType: 'Invitation',
        resourceId: current.id,
        requestId,
      });
      return updated;
    });
    return this.toDto(invitation, tenant, now);
  }

  /** Public, masked preview for `/auth/invite` (Plan 01 §5.3). */
  async preview(token: string, now: Date = new Date()): Promise<InvitationPreviewDto> {
    const invitation = await this.findByToken(token);
    const closed = this.closedState(invitation, now);
    if (closed) throw this.inviteClosed(closed);
    return {
      organisationName: invitation.organisation.displayName,
      roleLabel: ORGANISATION_ROLE_LABELS[invitation.role as OrganisationRole],
      emailMasked: maskEmail(invitation.emailNormalized) ?? '***',
      expiresAt: invitation.expiresAt.toISOString(),
    };
  }

  /**
   * Accept (Plan 01 §5.3): verified e-mail equal to the invited address; creates (or re-activates a
   * removed) ACTIVE membership in the same transaction as `accepted_at`.
   */
  async accept(actor: AuthenticatedActor, token: string, requestId: string, now: Date = new Date()): Promise<InvitationAcceptedDto> {
    const found = await this.findByToken(token);
    if (found.acceptedAt && found.acceptedByUserId === actor.userId) return this.acceptedResult(found);
    const closed = this.closedState(found, now);
    if (closed) throw this.inviteClosed(closed);

    const invitedEmailMasked = maskEmail(found.emailNormalized);
    const signedInAs = actor.email ? normaliseEmail(actor.email) : null;
    if (!signedInAs) {
      throw forbidden('EMAIL_VERIFICATION_REQUIRED', `Add and verify ${invitedEmailMasked} on your account to accept this invitation.`, {
        invitedEmailMasked,
      });
    }
    if (signedInAs !== found.emailNormalized) {
      throw forbidden('INVITE_EMAIL_MISMATCH', `This invitation was sent to ${invitedEmailMasked}. You are signed in as ${maskEmail(signedInAs)}.`, {
        invitedEmailMasked,
        signedInAsMasked: maskEmail(signedInAs),
      });
    }
    if (!actor.emailVerified) {
      throw forbidden('EMAIL_VERIFICATION_REQUIRED', `Verify ${invitedEmailMasked} to accept this invitation.`, { invitedEmailMasked });
    }

    return this.prisma.$transaction(async (tx) => {
      const current = await this.lockInvitation(tx, found.organisationId, found.id);
      if (current.acceptedAt && current.acceptedByUserId === actor.userId) return this.acceptedResult({ ...current, organisation: found.organisation });
      const stillClosed = this.closedState(current, now);
      if (stillClosed) throw this.inviteClosed(stillClosed);

      const role = current.role as InvitableOrganisationRole;
      const existing = await tx.membership.findUnique({
        where: { organisationId_userId: { organisationId: current.organisationId, userId: actor.userId } },
        select: { id: true, status: true },
      });
      if (existing && existing.status !== 'REMOVED') {
        throw new ApiException(HttpStatus.CONFLICT, 'CONFLICT', 'You are already a member of this workspace.', {
          reason: existing.status === 'ACTIVE' ? 'already_member' : 'membership_suspended',
          organisationSlug: found.organisation.slug,
        });
      }

      const membership = existing
        ? await tx.membership.update({
            where: { id: existing.id },
            data: { status: 'ACTIVE', role, invitedById: current.invitedById, joinedAt: now, removedAt: null, removedById: null },
            select: { id: true },
          })
        : await tx.membership.create({
            data: { organisationId: current.organisationId, userId: actor.userId, role, status: 'ACTIVE', invitedById: current.invitedById, joinedAt: now },
            select: { id: true },
          });
      await tx.invitation.update({ where: { id: current.id }, data: { acceptedAt: now, acceptedByUserId: actor.userId } });

      await this.outbox.append(tx, {
        eventType: 'invitation.accepted',
        aggregateId: current.id,
        payload: { invitationId: current.id, organisationId: current.organisationId, role },
      });
      await this.outbox.append(tx, {
        eventType: 'membership.created',
        aggregateId: membership.id,
        payload: { membershipId: membership.id, organisationId: current.organisationId, userId: actor.userId, role },
      });
      await this.audit.record(tx, {
        actorId: actor.userId,
        organisationId: current.organisationId,
        action: 'invitation.accepted',
        resourceType: 'Invitation',
        resourceId: current.id,
        requestId,
        metadata: { membershipId: membership.id, role, reactivated: Boolean(existing) },
      });
      return {
        membershipId: membership.id,
        organisationId: current.organisationId,
        organisationSlug: found.organisation.slug,
        organisationName: found.organisation.displayName,
        role,
        acceptedAt: now.toISOString(),
      };
    });
  }

  private async findByToken(token: string) {
    if (!isWellFormedInvitationToken(token)) throw notFound('This invitation link is not valid. Ask the workspace for a new invitation.');
    const invitation = await this.prisma.invitation.findUnique({
      where: { tokenHash: hashInvitationToken(token) },
      include: { organisation: { select: { id: true, slug: true, displayName: true, status: true } } },
    });
    if (!invitation || invitation.organisation.status === 'OFFBOARDED') {
      throw notFound('This invitation link is not valid. Ask the workspace for a new invitation.');
    }
    return invitation;
  }

  private async acceptedResult(invitation: Invitation & { organisation: { slug: string; displayName: string } }): Promise<InvitationAcceptedDto> {
    const membership = await this.prisma.membership.findUnique({
      where: { organisationId_userId: { organisationId: invitation.organisationId, userId: invitation.acceptedByUserId! } },
      select: { id: true, role: true, status: true },
    });
    if (!membership || membership.status !== 'ACTIVE') throw this.inviteClosed('accepted');
    return {
      membershipId: membership.id,
      organisationId: invitation.organisationId,
      organisationSlug: invitation.organisation.slug,
      organisationName: invitation.organisation.displayName,
      role: membership.role as OrganisationRole,
      acceptedAt: invitation.acceptedAt!.toISOString(),
    };
  }

  private closedState(invitation: Pick<Invitation, 'acceptedAt' | 'revokedAt' | 'revokedById' | 'expiresAt'>, now: Date): OpenInvitationState | null {
    const status = invitationStatus(invitation, now);
    return status === 'PENDING' ? null : status === 'ACCEPTED' ? 'accepted' : status === 'REVOKED' ? 'revoked' : 'expired';
  }

  private inviteClosed(reason: OpenInvitationState): ApiException {
    const message =
      reason === 'accepted'
        ? 'This invitation has already been used.'
        : reason === 'revoked'
          ? 'This invitation was withdrawn. Ask the workspace for a new one.'
          : 'This invitation has expired. Ask the workspace to send a new one.';
    return new ApiException(HttpStatus.GONE, 'INVITE_EXPIRED', message, { reason });
  }

  private async lockInvitation(tx: PrismaTx, organisationId: string, invitationId: string): Promise<Invitation> {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM invitations WHERE id = ${invitationId}::uuid AND organisation_id = ${organisationId}::uuid FOR UPDATE`;
    if (locked.length === 0) throw notFound('Invitation not found.');
    return tx.invitation.findUniqueOrThrow({ where: { id: invitationId } });
  }

  private async closeExpired(tx: PrismaTx, invitation: Invitation, now: Date): Promise<void> {
    // System close: no revokedById, so it still reads as EXPIRED (frees the one-open-invitation slot).
    await tx.invitation.update({ where: { id: invitation.id }, data: { revokedAt: now } });
    await this.outbox.append(tx, {
      eventType: 'invitation.expired',
      aggregateId: invitation.id,
      payload: { invitationId: invitation.id, organisationId: invitation.organisationId, role: invitation.role as InvitableOrganisationRole },
    });
  }

  private assertCanManage(tenant: TenantContext, invitationRole: OrganisationRole): void {
    if (!canInvite(tenant.role, invitationRole as InvitableOrganisationRole)) {
      throw forbidden('PERMISSION_DENIED', 'Your role cannot manage this invitation.', { role: tenant.role, invitedRole: invitationRole });
    }
  }

  private devAcceptUrl(token: string): string | null {
    if (isHostedEnvironment(this.env)) return null;
    return `${this.env.APP_BASE_URL.replace(/\/+$/, '')}/auth/invite?token=${encodeURIComponent(token)}`;
  }

  private toDto(row: Invitation, tenant: TenantContext, now: Date): TeamInvitationDto {
    const role = row.role as OrganisationRole;
    const status = invitationStatus(row, now);
    const canManage = hasTenantPermission(tenant, 'member:manage');
    const open = !row.acceptedAt && !row.revokedAt;
    return {
      id: row.id,
      organisationId: row.organisationId,
      emailMasked: maskEmail(row.emailNormalized) ?? '***',
      email: canManage ? row.emailNormalized : null,
      role,
      roleLabel: ORGANISATION_ROLE_LABELS[role],
      status,
      sendCount: row.sendCount,
      invitedById: row.invitedById,
      expiresAt: row.expiresAt.toISOString(),
      acceptedAt: row.acceptedAt?.toISOString() ?? null,
      revokedAt: row.revokedAt?.toISOString() ?? null,
      lastSentAt: row.lastSentAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      manageable: canManage && open && role !== 'OWNER' && canInvite(tenant.role, role as InvitableOrganisationRole),
    };
  }
}

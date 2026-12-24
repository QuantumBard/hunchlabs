import { ORGANISATION_ROLE_LABELS, type OrganisationRole } from '@hunchlabs/contracts';
import type { PrismaClient } from '@hunchlabs/database';
import { renderEmailTemplate } from '@hunchlabs/email';
import type { Job } from 'bullmq';

import type { OutboxJobData } from '../../queues.js';
import { type EmailTransport, maskAddress } from './email-transport.js';
import { deriveInvitationToken, invitationTokenKey } from './invitation-token.js';

/** Outbox events routed to the `team-invitation-email` queue (Plan 01 §5.3). */
export const TEAM_INVITATION_EMAIL_EVENTS = ['invitation.created', 'invitation.resent'] as const;

/** `idempotency_records` operation: one e-mail per invitation link version (`sendCount`). */
export const TEAM_INVITATION_EMAIL_OPERATION = 'email.team_invitation';

export type TeamInvitationEmailResult =
  | { status: 'sent'; invitationId: string; sendCount: number }
  | { status: 'skipped'; reason: 'not_an_invitation_event' | 'invitation_not_found' | 'invitation_closed' | 'already_sent' };

export interface TeamInvitationEmailDeps {
  db: Pick<PrismaClient, 'outboxEvent' | 'invitation' | 'user' | 'idempotencyRecord'>;
  transport: EmailTransport;
  encryptionKey: string;
  appBaseUrl: string;
  now?: () => Date;
  log?: (message: string) => void;
}

/**
 * Sends the workspace invitation e-mail for `invitation.created` / `invitation.resent`. Re-reads
 * the invitation (the payload carries ids only), rebuilds the current link from `(id, sendCount)`
 * — so a stale "created" job still mails the valid link — and skips closed invitations. The token
 * and the address never reach logs.
 */
export function createTeamInvitationEmailProcessor(deps: TeamInvitationEmailDeps) {
  const key = invitationTokenKey(deps.encryptionKey);
  const appBaseUrl = deps.appBaseUrl.replace(/\/+$/, '');
  const now = deps.now ?? (() => new Date());
  const log = deps.log ?? ((message: string) => console.log(`[team-invitation-email] ${message}`));

  return async function processTeamInvitationEmail(job: Pick<Job<OutboxJobData>, 'data'>): Promise<TeamInvitationEmailResult> {
    const event = await deps.db.outboxEvent.findUnique({ where: { id: job.data.eventId }, select: { eventType: true, payload: true } });
    if (!event || !(TEAM_INVITATION_EMAIL_EVENTS as readonly string[]).includes(event.eventType)) {
      return { status: 'skipped', reason: 'not_an_invitation_event' };
    }
    const invitationId = (event.payload as { invitationId?: unknown } | null)?.invitationId;
    if (typeof invitationId !== 'string') return { status: 'skipped', reason: 'invitation_not_found' };

    const invitation = await deps.db.invitation.findUnique({
      where: { id: invitationId },
      include: { organisation: { select: { displayName: true, status: true } } },
    });
    if (!invitation) return { status: 'skipped', reason: 'invitation_not_found' };
    if (invitation.acceptedAt || invitation.revokedAt || invitation.expiresAt.getTime() <= now().getTime() || invitation.organisation.status === 'OFFBOARDED') {
      log(`invitation ${invitation.id} is closed; no e-mail`);
      return { status: 'skipped', reason: 'invitation_closed' };
    }

    const idempotency = { actorId: invitation.id, operation: TEAM_INVITATION_EMAIL_OPERATION, key: String(invitation.sendCount) };
    if (await deps.db.idempotencyRecord.findUnique({ where: { actorId_operation_key: idempotency }, select: { id: true } })) {
      return { status: 'skipped', reason: 'already_sent' };
    }

    const inviter = await deps.db.user.findUnique({ where: { id: invitation.invitedById }, select: { name: true } });
    const token = deriveInvitationToken(key, invitation.id, invitation.sendCount);
    const role = invitation.role as OrganisationRole;
    const email = renderEmailTemplate('workspace_invitation', {
      organisationName: invitation.organisation.displayName,
      inviterName: inviter?.name ?? undefined,
      roleLabel: ORGANISATION_ROLE_LABELS[role],
      acceptUrl: `${appBaseUrl}/auth/invite?token=${encodeURIComponent(token)}`,
      expiresAt: invitation.expiresAt.toISOString(),
      appBaseUrl,
    });

    const sent = await deps.transport.send({
      to: invitation.emailNormalized,
      ...email,
      idempotencyKey: `team-invitation:${invitation.id}:${invitation.sendCount}`,
    });
    try {
      await deps.db.idempotencyRecord.create({
        data: {
          ...idempotency,
          requestHash: job.data.eventId,
          statusCode: 200,
          responseBody: { transport: deps.transport.name, messageId: sent.messageId },
          expiresAt: new Date(invitation.expiresAt.getTime() + 86_400_000),
        },
      });
    } catch (error) {
      // A concurrent job for the same link version recorded first: the e-mail went out either way.
      if ((error as { code?: string }).code !== 'P2002') throw error;
    }
    log(`sent invitation ${invitation.id} (send ${invitation.sendCount}) to ${maskAddress(invitation.emailNormalized)} via ${deps.transport.name}`);
    return { status: 'sent', invitationId: invitation.id, sendCount: invitation.sendCount };
  };
}

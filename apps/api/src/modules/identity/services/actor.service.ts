import { Inject, Injectable, Logger } from '@nestjs/common';
import { type AuthenticatedActor, platformPermissionsForRoles } from '@hunchlabs/auth';
import type { ApiEnv } from '@hunchlabs/config';
import type { PlatformRole } from '@hunchlabs/contracts';

import { forbidden, unauthorized } from '../../../common/errors/api.exception';
import { API_ENV } from '../../../config/api-config.module';
import { OutboxService } from '../../../infrastructure/platform/outbox.service';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import type { AuthFactsSource } from '../auth-facts/auth-facts';
import { AUTH_SNAPSHOT_READER } from '../identity.tokens';
import type { VerifiedAccessToken } from '../jwt/supabase-jwt.verifier';
import { ConsentService } from './consent.service';

/**
 * Turns a verified token into the request's `AuthenticatedActor` (Plan 01 §6.3): loads the users
 * row, enforces status and session liveness, syncs changed contacts, and computes consent state.
 */
@Injectable()
export class ActorService {
  private readonly logger = new Logger('ActorService');
  private readonly staffDomains: readonly string[];

  constructor(
    private readonly prisma: PrismaService,
    private readonly consents: ConsentService,
    private readonly outbox: OutboxService,
    @Inject(AUTH_SNAPSHOT_READER) private readonly facts: AuthFactsSource,
    @Inject(API_ENV) env: ApiEnv,
  ) {
    this.staffDomains = env.STAFF_EMAIL_DOMAINS.map((domain) => domain.toLowerCase());
  }

  async resolve(token: VerifiedAccessToken): Promise<AuthenticatedActor> {
    const session = await this.facts.session(token);
    if (!session.exists || (session.notAfter && session.notAfter.getTime() <= Date.now())) {
      throw unauthorized('SESSION_REVOKED', 'This session has ended. Sign in again.');
    }

    let user = await this.prisma.user.findUnique({
      where: { id: token.sub },
      include: { platformRoles: { where: { revokedAt: null }, select: { role: true } } },
    });
    if (user?.status === 'SUSPENDED') throw forbidden('ACCOUNT_SUSPENDED', 'This account is suspended.');
    if (user?.status === 'DELETED') throw unauthorized('AUTH_REQUIRED', 'This account no longer exists.');

    const snapshot = await this.facts.snapshot(token);
    if (user && snapshot) {
      const synced = await this.syncContacts(user, snapshot);
      if (synced) user = { ...user, ...synced };
    }

    const consent = user ? await this.consents.requiredStatus(user.id) : null;
    const email = user ? user.emailNormalized : (snapshot?.email ?? token.email);
    const platformRoles = this.effectivePlatformRoles(
      (user?.platformRoles ?? []).map((assignment) => assignment.role as PlatformRole),
      email,
    );

    return {
      userId: token.sub,
      authSubjectId: user?.authSubjectId ?? token.sub,
      sessionId: token.sessionId,
      aal: token.aal,
      amr: token.amr,
      mfaVerified: token.aal === 'aal2',
      // An aal2 session proves a verified factor even while the cached snapshot predates enrolment.
      mfaEnrolled: (snapshot?.hasVerifiedTotp ?? false) || token.aal === 'aal2',
      email,
      emailVerified: user ? user.emailVerifiedAt !== null : Boolean(snapshot?.emailConfirmedAt),
      phone: user ? user.phoneE164 : (snapshot?.phone ?? token.phone),
      phoneVerified: user ? user.phoneVerifiedAt !== null : Boolean(snapshot?.phoneConfirmedAt),
      provisioned: user !== null,
      needsConsent: consent ? consent.needsConsent || user?.ageConfirmedAt === null : true,
      status: user?.status ?? null,
      primaryIntent: user?.primaryIntent ?? null,
      sellerAccessGranted: Boolean(user?.sellerAccessGrantedAt),
      platformRoles,
      platformPermissions: platformPermissionsForRoles(platformRoles),
      issuedAt: token.issuedAt,
    };
  }

  /** Staff roles only count for accounts on an allowed staff e-mail domain (when configured). */
  private effectivePlatformRoles(roles: PlatformRole[], email: string | null): PlatformRole[] {
    if (roles.length === 0 || this.staffDomains.length === 0) return roles;
    const domain = email?.split('@')[1]?.toLowerCase();
    return domain && this.staffDomains.includes(domain) ? roles : [];
  }

  /**
   * Copies verified contact changes from Supabase (Plan 01 §11.3). Only confirmed values are
   * written; a conflict with another account is logged and skipped (support resolves it).
   */
  private async syncContacts(
    user: { id: string; emailNormalized: string | null; emailVerifiedAt: Date | null; phoneE164: string | null; phoneVerifiedAt: Date | null },
    snapshot: Awaited<ReturnType<AuthFactsSource['snapshot']>>,
  ): Promise<Partial<typeof user> | null> {
    if (!snapshot) return null;
    const changes: Partial<typeof user> = {};
    const events: Array<{ field: 'email' | 'phone'; verified: boolean }> = [];

    if (snapshot.email && snapshot.emailConfirmedAt) {
      if (snapshot.email !== user.emailNormalized || !user.emailVerifiedAt) {
        changes.emailNormalized = snapshot.email;
        changes.emailVerifiedAt = snapshot.emailConfirmedAt;
        if (snapshot.email !== user.emailNormalized) events.push({ field: 'email', verified: true });
      }
    }
    if (snapshot.phone && snapshot.phoneConfirmedAt) {
      if (snapshot.phone !== user.phoneE164 || !user.phoneVerifiedAt) {
        changes.phoneE164 = snapshot.phone;
        changes.phoneVerifiedAt = snapshot.phoneConfirmedAt;
        if (snapshot.phone !== user.phoneE164) events.push({ field: 'phone', verified: true });
      }
    }
    if (Object.keys(changes).length === 0) return null;

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.user.update({ where: { id: user.id }, data: changes });
        for (const event of events) {
          await this.outbox.append(tx, { eventType: 'user.contact_changed', aggregateId: user.id, payload: { userId: user.id, ...event } });
        }
      });
      this.facts.invalidate(user.id);
      return changes;
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        this.logger.warn(`Contact sync for user ${user.id} skipped: contact already linked to another account`);
        return null;
      }
      throw error;
    }
  }
}

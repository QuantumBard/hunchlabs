import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { type AuthenticatedActor, isStepUpSatisfied, newestAuthTimestamp, nowEpochSeconds } from '@hunchlabs/auth';
import { type ApiEnv, isHostedEnvironment } from '@hunchlabs/config';
import type { StaffSessionDto } from '@hunchlabs/contracts';

import { unauthorized } from '../../../common/errors/api.exception';
import type { ApiRequest } from '../../../common/request';
import { API_ENV } from '../../../config/api-config.module';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import type { AuthFactsSource } from '../../identity/auth-facts/auth-facts';
import { AUTH_SNAPSHOT_READER } from '../../identity/identity.tokens';
import { STAFF_SESSION_LIMITS_TOKEN } from '../admin-identity.constants';
import {
  evaluateStaffSession,
  sessionExpiresAtSec,
  sessionStartFromAmr,
  type StaffSessionFacts,
  type StaffSessionLimits,
  staffSignInMethodAllowed,
} from '../domain/staff-session.policy';

type SessionTimesRow = { created_at: Date | null; refreshed_at: Date | null };

const toIso = (epochSec: number | null) => (epochSec === null ? null : new Date(epochSec * 1000).toISOString());

/** Reads the facts behind the staff session limits (Plan 01 §4.4). */
@Injectable()
export class StaffSessionService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(AUTH_SNAPSHOT_READER) private readonly facts: AuthFactsSource,
    @Inject(STAFF_SESSION_LIMITS_TOKEN) readonly limits: StaffSessionLimits,
    @Inject(API_ENV) private readonly env: Pick<ApiEnv, 'STEP_UP_MAX_AGE_SEC' | 'NODE_ENV' | 'APP_ENV'>,
  ) {}

  /** Hosted environments accept Google-established staff sessions only. */
  signInMethodAllowed(actor: Pick<AuthenticatedActor, 'amr'>): boolean {
    return staffSignInMethodAllowed(actor.amr, isHostedEnvironment(this.env));
  }

  /**
   * `supabase_db`: `auth.sessions.created_at/refreshed_at` via `identity_private.session_state`.
   * `jwt_claims` (local dev, tests): start = oldest `amr` entry; idleness is left to the admin app.
   */
  async sessionFacts(actor: Pick<AuthenticatedActor, 'sessionId' | 'amr'>): Promise<StaffSessionFacts> {
    const fromAmr: StaffSessionFacts = { startedAtSec: sessionStartFromAmr(actor.amr), lastActiveAtSec: null };
    if (this.facts.kind !== 'supabase_db' || !actor.sessionId) return fromAmr;
    const rows = await this.prisma.$queryRaw<SessionTimesRow[]>`
      SELECT created_at, refreshed_at::timestamptz AS refreshed_at FROM identity_private.session_state(${actor.sessionId}::uuid)`;
    const row = rows[0];
    if (!row) return fromAmr;
    const toSec = (date: Date | null) => (date ? Math.floor(date.getTime() / 1000) : null);
    return { startedAtSec: toSec(row.created_at) ?? fromAmr.startedAtSec, lastActiveAtSec: toSec(row.refreshed_at) };
  }

  /** `GET /v1/admin/session`. */
  async describe(actor: AuthenticatedActor): Promise<StaffSessionDto> {
    const facts = await this.sessionFacts(actor);
    const now = nowEpochSeconds();
    const totpAt = newestAuthTimestamp(actor.amr, 'totp');
    const stepUpFresh = isStepUpSatisfied(actor, now, this.env.STEP_UP_MAX_AGE_SEC) && totpAt !== null;
    return {
      userId: actor.userId,
      email: actor.email,
      roles: [...actor.platformRoles],
      permissions: [...actor.platformPermissions],
      aal: actor.aal,
      sessionStartedAt: toIso(facts.startedAtSec),
      sessionExpiresAt: toIso(sessionExpiresAtSec(facts, this.limits)),
      idleTimeoutSec: this.limits.idleSec,
      stepUpFreshUntil: stepUpFresh ? toIso(totpAt + this.env.STEP_UP_MAX_AGE_SEC) : null,
    };
  }
}

/**
 * Staff session rules on every admin-identity route (Plan 01 §4.4, §7.3): 12 h absolute, 60 min
 * idle, and Google-only sign-in in hosted environments; 401 SESSION_REVOKED with `details.reason`.
 * Non-staff callers pass through to StaffGuard, which answers 403 STAFF_ONLY.
 */
@Injectable()
export class StaffSessionGuard implements CanActivate {
  constructor(private readonly sessions: StaffSessionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const actor = context.switchToHttp().getRequest<ApiRequest>().actor;
    if (!actor || actor.platformRoles.length === 0) return true;
    if (!this.sessions.signInMethodAllowed(actor)) {
      throw unauthorized('SESSION_REVOKED', 'Staff sign in with Google. Sign in again.', { reason: 'STAFF_SIGN_IN_METHOD' });
    }

    const verdict = evaluateStaffSession(await this.sessions.sessionFacts(actor), nowEpochSeconds(), this.sessions.limits);
    if (verdict !== 'OK') {
      throw unauthorized(
        'SESSION_REVOKED',
        verdict === 'STAFF_SESSION_IDLE' ? 'Your staff session was idle for too long. Sign in again.' : 'Staff sessions last 12 hours. Sign in again.',
        { reason: verdict },
      );
    }
    return true;
  }
}

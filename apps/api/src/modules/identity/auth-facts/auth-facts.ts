import type { AuthUserSnapshot, SessionState } from '@hunchlabs/application';
import { type ApiEnv, resolveAuthSnapshotSource } from '@hunchlabs/config';

import type { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import type { VerifiedAccessToken } from '../jwt/supabase-jwt.verifier';
import { isSnapshotKeyOf, tokenSnapshotKey, userSnapshotKey } from './snapshot-keys';
import { SupabaseApiAuthFacts } from './supabase-api-auth-facts';
import { TtlCache } from './ttl-cache';

/**
 * Where the API learns auth facts the JWT does not carry (verified contacts, MFA factors,
 * session liveness). `supabase_db` reads `identity_private.*` SECURITY DEFINER functions
 * (Plan 01 §6.4); `jwt_claims` trusts the verified token (local development and tests only —
 * env validation refuses it in staging/production).
 */
export interface AuthFactsSource {
  /** `supabase_api` = GoTrue admin API (a real local Supabase Auth next to the compose Postgres). */
  readonly kind: 'supabase_db' | 'jwt_claims' | 'supabase_api';
  snapshot(token: VerifiedAccessToken): Promise<AuthUserSnapshot | null>;
  /** Out-of-request lookup (risk engine, admin). `jwt_claims` has no source and returns null. */
  snapshotByUserId(userId: string): Promise<AuthUserSnapshot | null>;
  session(token: VerifiedAccessToken): Promise<SessionState>;
  /** Drop cached facts after a write we caused (e.g. contact sync). */
  invalidate(userId: string): void;
}

export class JwtClaimsAuthFacts implements AuthFactsSource {
  readonly kind = 'jwt_claims' as const;

  async snapshot(token: VerifiedAccessToken): Promise<AuthUserSnapshot> {
    const issued = new Date(token.issuedAt * 1000);
    return {
      id: token.sub,
      email: token.email,
      phone: token.phone,
      emailConfirmedAt: token.email && token.dev?.emailVerified ? issued : null,
      phoneConfirmedAt: token.phone && token.dev?.phoneVerified ? issued : null,
      identities: token.provider ? [{ provider: token.provider, createdAt: null, lastSignInAt: issued }] : [],
      hasVerifiedTotp: token.dev?.mfaEnrolled === true || token.aal === 'aal2',
    };
  }

  async snapshotByUserId(): Promise<AuthUserSnapshot | null> {
    return null;
  }

  async session(): Promise<SessionState> {
    return { exists: true, notAfter: null };
  }

  invalidate(): void {}
}

type SnapshotRow = {
  id: string;
  email: string | null;
  phone: string | null;
  email_confirmed_at: Date | null;
  phone_confirmed_at: Date | null;
  identities: Array<{ provider: string; created_at: string | null; last_sign_in_at: string | null }> | null;
  has_verified_totp: boolean;
};

type SessionRow = { session_exists: boolean; not_after: Date | null };

export class SupabaseDbAuthFacts implements AuthFactsSource {
  readonly kind = 'supabase_db' as const;
  private readonly snapshots: TtlCache<AuthUserSnapshot | null>;
  private readonly sessions: TtlCache<SessionState>;

  constructor(
    private readonly prisma: PrismaService,
    ttlSec: number,
  ) {
    this.snapshots = new TtlCache(ttlSec * 1000);
    this.sessions = new TtlCache(ttlSec * 1000);
  }

  snapshot(token: VerifiedAccessToken): Promise<AuthUserSnapshot | null> {
    return this.snapshots.getOrLoad(tokenSnapshotKey(token), () => this.loadSnapshot(token.sub));
  }

  snapshotByUserId(userId: string): Promise<AuthUserSnapshot | null> {
    return this.snapshots.getOrLoad(userSnapshotKey(userId), () => this.loadSnapshot(userId));
  }

  private async loadSnapshot(userId: string): Promise<AuthUserSnapshot | null> {
    const rows = await this.prisma.$queryRaw<SnapshotRow[]>`
      SELECT * FROM identity_private.auth_user_snapshot(${userId}::uuid)`;
    const row = rows[0];
    if (!row) return null;
    const phone = row.phone ? (row.phone.startsWith('+') ? row.phone : `+${row.phone}`) : null;
    return {
      id: row.id,
      email: row.email?.toLowerCase() ?? null,
      phone,
      emailConfirmedAt: row.email_confirmed_at,
      phoneConfirmedAt: row.phone_confirmed_at,
      identities: (row.identities ?? []).map((identity) => ({
        provider: identity.provider,
        createdAt: identity.created_at ? new Date(identity.created_at) : null,
        lastSignInAt: identity.last_sign_in_at ? new Date(identity.last_sign_in_at) : null,
      })),
      hasVerifiedTotp: row.has_verified_totp,
    };
  }

  session(token: VerifiedAccessToken): Promise<SessionState> {
    if (!token.sessionId) return Promise.resolve({ exists: false, notAfter: null });
    const sessionId = token.sessionId;
    return this.sessions.getOrLoad(sessionId, async () => {
      const rows = await this.prisma.$queryRaw<SessionRow[]>`
        SELECT session_exists, not_after FROM identity_private.session_state(${sessionId}::uuid)`;
      const row = rows[0];
      return { exists: row?.session_exists === true, notAfter: row?.not_after ?? null };
    });
  }

  invalidate(userId: string): void {
    this.snapshots.deleteWhere(isSnapshotKeyOf(userId));
  }
}

/**
 * Picks the facts source (`resolveAuthSnapshotSource`): `supabase_db` (hosted), `supabase_api` (a
 * real local Supabase Auth whose `auth` schema is elsewhere; env validation requires SUPABASE_URL +
 * SUPABASE_SECRET_KEY) or `jwt_claims` (dev tokens).
 */
export function createAuthFactsSource(env: ApiEnv, prisma: PrismaService): AuthFactsSource {
  switch (resolveAuthSnapshotSource(env)) {
    case 'supabase_db':
      return new SupabaseDbAuthFacts(prisma, env.SESSION_CACHE_TTL_SEC);
    case 'supabase_api':
      if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
        throw new Error('AUTH_SNAPSHOT_SOURCE=supabase_api needs SUPABASE_URL and SUPABASE_SECRET_KEY');
      }
      return new SupabaseApiAuthFacts(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, env.SESSION_CACHE_TTL_SEC);
    case 'jwt_claims':
      return new JwtClaimsAuthFacts();
  }
}

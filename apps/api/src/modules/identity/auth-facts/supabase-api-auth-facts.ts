import { HttpStatus, Logger } from '@nestjs/common';
import type { AuthUserSnapshot, SessionState } from '@hunchlabs/application';

import { ApiException } from '../../../common/errors/api.exception';
import type { VerifiedAccessToken } from '../jwt/supabase-jwt.verifier';
import type { AuthFactsSource } from './auth-facts';
import { isSnapshotKeyOf, tokenSnapshotKey, userSnapshotKey } from './snapshot-keys';
import { TtlCache } from './ttl-cache';

type FetchLike = (input: string, init: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;

interface GoTrueAdminUser {
  id?: unknown;
  email?: unknown;
  phone?: unknown;
  email_confirmed_at?: unknown;
  phone_confirmed_at?: unknown;
  identities?: Array<{ provider?: unknown; created_at?: unknown; last_sign_in_at?: unknown }> | null;
  factors?: Array<{ factor_type?: unknown; status?: unknown }> | null;
}

/**
 * Auth facts from the GoTrue admin API (`GET {SUPABASE_URL}/auth/v1/admin/users/{id}`, server
 * secret key), for a real Supabase Auth server whose `auth` schema is not in the app database:
 * the local Supabase stack next to the compose Postgres. Selected by `AUTH_SNAPSHOT_SOURCE=supabase_api`.
 *
 * Verified contacts, TOTP factors and identities come from GoTrue, never from token metadata
 * (`user_metadata.*_verified` is user-writable and stale). Session liveness is not exposed by that
 * API, so it behaves like `jwt_claims` (the token's own expiry); hosted environments use `supabase_db`.
 */
export class SupabaseApiAuthFacts implements AuthFactsSource {
  readonly kind = 'supabase_api' as const;
  private readonly logger = new Logger('SupabaseApiAuthFacts');
  private readonly snapshots: TtlCache<AuthUserSnapshot | null>;
  private readonly baseUrl: string;

  constructor(
    baseUrl: string,
    private readonly secretKey: string,
    ttlSec: number,
    private readonly fetchImpl: FetchLike = (input, init) => fetch(input, init),
    private readonly timeoutMs = 3_000,
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.snapshots = new TtlCache(ttlSec * 1000);
  }

  snapshot(token: VerifiedAccessToken): Promise<AuthUserSnapshot | null> {
    return this.snapshots.getOrLoad(tokenSnapshotKey(token), () => this.load(token.sub));
  }

  snapshotByUserId(userId: string): Promise<AuthUserSnapshot | null> {
    return this.snapshots.getOrLoad(userSnapshotKey(userId), () => this.load(userId));
  }

  async session(token: VerifiedAccessToken): Promise<SessionState> {
    return { exists: token.sessionId !== null, notAfter: null };
  }

  invalidate(userId: string): void {
    this.snapshots.deleteWhere(isSnapshotKeyOf(userId));
  }

  /** Fails closed: any lookup failure is a 503, never "unverified" or "no such user". */
  private async load(userId: string): Promise<AuthUserSnapshot | null> {
    let response: Awaited<ReturnType<FetchLike>>;
    try {
      response = await this.fetchImpl(`${this.baseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
        method: 'GET',
        headers: { apikey: this.secretKey, authorization: `Bearer ${this.secretKey}`, accept: 'application/json' },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      const timedOut = (error as { name?: string }).name === 'TimeoutError' || (error as { name?: string }).name === 'AbortError';
      this.logger.error(`Auth admin user lookup ${timedOut ? 'timed out' : 'failed'}`);
      throw unavailable();
    }
    if (response.status === 404) return null;
    if (!response.ok) {
      this.logger.error(`Auth admin user lookup failed with HTTP ${response.status}`);
      throw unavailable();
    }
    try {
      return toSnapshot((await response.json()) as GoTrueAdminUser, userId);
    } catch {
      throw unavailable();
    }
  }
}

function unavailable(): ApiException {
  return new ApiException(HttpStatus.SERVICE_UNAVAILABLE, 'SERVICE_UNAVAILABLE', 'Sign-in checks are temporarily unavailable. Try again shortly.');
}

/** Maps a GoTrue user object to the snapshot shape (phone digits → E.164, lower-cased email). */
export function toSnapshot(user: GoTrueAdminUser, fallbackId: string): AuthUserSnapshot {
  const email = typeof user.email === 'string' && user.email.includes('@') ? user.email.trim().toLowerCase() : null;
  const rawPhone = typeof user.phone === 'string' ? user.phone.replace(/[^\d+]/g, '') : '';
  const phone = rawPhone ? (rawPhone.startsWith('+') ? rawPhone : `+${rawPhone}`) : null;
  return {
    id: typeof user.id === 'string' ? user.id.toLowerCase() : fallbackId,
    email,
    phone,
    emailConfirmedAt: email ? toDate(user.email_confirmed_at) : null,
    phoneConfirmedAt: phone ? toDate(user.phone_confirmed_at) : null,
    identities: (user.identities ?? [])
      .filter((identity) => typeof identity.provider === 'string')
      .map((identity) => ({
        provider: identity.provider as string,
        createdAt: toDate(identity.created_at),
        lastSignInAt: toDate(identity.last_sign_in_at),
      })),
    hasVerifiedTotp: (user.factors ?? []).some((factor) => factor.factor_type === 'totp' && factor.status === 'verified'),
  };
}

function toDate(value: unknown): Date | null {
  if (typeof value !== 'string' || value === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

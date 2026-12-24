import { Logger } from '@nestjs/common';
import { type ApiEnv, type AuthSnapshotSource, isHostedEnvironment, resolveAuthSnapshotSource } from '@hunchlabs/config';

import type { PrismaService } from '../../../infrastructure/prisma/prisma.service';

export type RecoveryContact = { type: 'phone' | 'email'; value: string };

/**
 * Supabase Auth admin operations the staff console needs (Plan 01 §4.1, §4.4). Server-only: the
 * real adapter uses SUPABASE_SECRET_KEY. Local dev and tests use the in-memory mock.
 */
export interface AuthAdminPort {
  readonly kind: 'mock' | 'supabase';
  /** Stop token refreshes for a suspended user (the API status check is the immediate control). */
  banUser(userId: string): Promise<void>;
  unbanUser(userId: string): Promise<void>;
  /** Support-assisted recovery: replace the contact and mark it confirmed. */
  replaceContact(userId: string, contact: RecoveryContact): Promise<void>;
  /** Lost authenticator (Plan 01 §7.1): delete every MFA factor; returns how many were removed. */
  deleteMfaFactors(userId: string): Promise<number>;
  /** Sign the user out everywhere. */
  revokeAllSessions(userId: string): Promise<void>;
}

export type AuthAdminCall =
  | { op: 'ban' | 'unban' | 'revokeAllSessions' | 'deleteMfaFactors'; userId: string }
  | { op: 'replaceContact'; userId: string; contactType: RecoveryContact['type'] };

/** Records calls (contact type only, never the value) so tests can assert on them. */
export class MockAuthAdmin implements AuthAdminPort {
  readonly kind = 'mock' as const;
  readonly calls: AuthAdminCall[] = [];
  /** Set to make the next call throw (tests of rollback paths). */
  failNext: Error | null = null;

  private maybeFail(): void {
    if (this.failNext) {
      const error = this.failNext;
      this.failNext = null;
      throw error;
    }
  }

  async banUser(userId: string): Promise<void> {
    this.maybeFail();
    this.calls.push({ op: 'ban', userId });
  }

  async unbanUser(userId: string): Promise<void> {
    this.maybeFail();
    this.calls.push({ op: 'unban', userId });
  }

  async replaceContact(userId: string, contact: RecoveryContact): Promise<void> {
    this.maybeFail();
    this.calls.push({ op: 'replaceContact', userId, contactType: contact.type });
  }

  /** Factors the mock reports as removed. */
  mfaFactorCount = 1;

  async deleteMfaFactors(userId: string): Promise<number> {
    this.maybeFail();
    this.calls.push({ op: 'deleteMfaFactors', userId });
    return this.mfaFactorCount;
  }

  async revokeAllSessions(userId: string): Promise<void> {
    this.maybeFail();
    this.calls.push({ op: 'revokeAllSessions', userId });
  }
}

/** Long ban used for suspension (GoTrue `ban_duration`; "none" lifts it). */
const SUSPENSION_BAN_DURATION = '876000h';

/**
 * Calls run inside approval transactions (row locks held), so each one is short and a factor
 * reset as a whole stays well inside the 20 s transaction timeout.
 */
export const SUPABASE_ADMIN_CALL_TIMEOUT_MS = 5_000;
export const SUPABASE_FACTOR_RESET_BUDGET_MS = 15_000;

/**
 * How sessions are revoked: `db` calls `identity_private.revoke_user_sessions` (only with
 * `supabase_db`, where the API shares Supabase's Postgres); `none` logs and returns.
 */
export type SessionRevocationMode = 'db' | 'none';

/**
 * GoTrue admin API (`{SUPABASE_URL}/auth/v1/admin/users/{id}` and `/factors`, the endpoints behind
 * `auth.admin.updateUserById` and `auth.admin.mfa.deleteFactor`). Tests inject `fetchImpl`.
 * Session revocation uses the DB function from the identity owner; without it the call logs and returns.
 */
export class SupabaseAuthAdmin implements AuthAdminPort {
  readonly kind = 'supabase' as const;
  private readonly logger = new Logger('SupabaseAuthAdmin');

  constructor(
    private readonly baseUrl: string,
    private readonly secretKey: string,
    private readonly prisma: Pick<PrismaService, '$executeRaw'>,
    private readonly sessionRevocation: SessionRevocationMode,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  banUser(userId: string): Promise<void> {
    return this.updateUser(userId, { ban_duration: SUSPENSION_BAN_DURATION });
  }

  unbanUser(userId: string): Promise<void> {
    return this.updateUser(userId, { ban_duration: 'none' });
  }

  replaceContact(userId: string, contact: RecoveryContact): Promise<void> {
    return this.updateUser(
      userId,
      contact.type === 'phone' ? { phone: contact.value.replace(/^\+/, ''), phone_confirm: true } : { email: contact.value, email_confirm: true },
    );
  }

  /**
   * Idempotent: a factor already gone (404) counts as removed by an earlier attempt, so a partial
   * failure (one deleted, the next refused) converges when the approval is retried.
   */
  async deleteMfaFactors(userId: string): Promise<number> {
    const deadline = this.now() + SUPABASE_FACTOR_RESET_BUDGET_MS;
    const base = `${this.usersUrl(userId)}/factors`;
    const listed = await this.fetchImpl(base, { method: 'GET', headers: this.headers(), signal: this.callSignal(deadline) });
    if (!listed.ok) throw new Error(`Supabase factor list failed with HTTP ${listed.status}`);
    const body = (await listed.json()) as unknown;
    const factors = Array.isArray(body) ? body : [];
    let removed = 0;
    for (const factor of factors) {
      const id = factor && typeof factor === 'object' ? (factor as { id?: unknown }).id : undefined;
      if (typeof id !== 'string') continue;
      const response = await this.fetchImpl(`${base}/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: this.headers(),
        signal: this.callSignal(deadline),
      });
      if (response.status === 404) continue;
      if (!response.ok) throw new Error(`Supabase factor delete failed with HTTP ${response.status}`);
      removed += 1;
    }
    return removed;
  }

  async revokeAllSessions(userId: string): Promise<void> {
    if (this.sessionRevocation === 'none') {
      this.logger.warn(`Session revocation needs AUTH_SNAPSHOT_SOURCE=supabase_db; sessions of ${userId} stay valid until they expire`);
      return;
    }
    try {
      await this.prisma.$executeRaw`SELECT identity_private.revoke_user_sessions(${userId}::uuid)`;
    } catch (error) {
      this.logger.error(`Could not revoke sessions for ${userId}: ${(error as Error).message}`);
    }
  }

  /** Per-call timeout, capped by what is left of the overall budget. */
  private callSignal(deadline?: number): AbortSignal {
    const remaining = deadline === undefined ? SUPABASE_ADMIN_CALL_TIMEOUT_MS : deadline - this.now();
    if (remaining <= 0) throw new Error('Supabase admin time budget exhausted');
    return AbortSignal.timeout(Math.min(SUPABASE_ADMIN_CALL_TIMEOUT_MS, remaining));
  }

  private usersUrl(userId: string): string {
    return `${this.baseUrl.replace(/\/+$/, '')}/auth/v1/admin/users/${encodeURIComponent(userId)}`;
  }

  private headers(): Record<string, string> {
    return { apikey: this.secretKey, Authorization: `Bearer ${this.secretKey}`, 'Content-Type': 'application/json' };
  }

  private async updateUser(userId: string, body: Record<string, unknown>): Promise<void> {
    const response = await this.fetchImpl(this.usersUrl(userId), {
      method: 'PUT',
      headers: this.headers(),
      body: JSON.stringify(body),
      signal: this.callSignal(),
    });
    if (!response.ok) throw new Error(`Supabase admin update failed with HTTP ${response.status}`);
  }
}

/**
 * Real adapter whenever the API reads real Supabase facts (`supabase_db` hosted, `supabase_api`
 * against the local stack) and holds the secret key. Session revocation stays `supabase_db`-only.
 */
export function createAuthAdminPort(env: ApiEnv, prisma: Pick<PrismaService, '$executeRaw'>): AuthAdminPort {
  const source: AuthSnapshotSource = resolveAuthSnapshotSource(env);
  if (source !== 'jwt_claims' && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY) {
    return new SupabaseAuthAdmin(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, prisma, source === 'supabase_db' ? 'db' : 'none');
  }
  if (isHostedEnvironment(env)) {
    new Logger('AuthAdminPort').warn('SUPABASE_SECRET_KEY missing: suspension bans and recovery contact changes stay local to the API');
  }
  return new MockAuthAdmin();
}

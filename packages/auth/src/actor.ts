import type { OrganisationRole, PlatformRole, UserIntent, UserStatus } from '@hunchlabs/contracts';

import type { Permission } from './permissions.js';
import type { PlatformPermission } from './platform.js';
import { DEFAULT_RECENT_AUTH_MAX_AGE_SEC, DEFAULT_STEP_UP_MAX_AGE_SEC } from './step-up.js';

/** One JWT `amr` entry (Supabase: newest first; `timestamp` in epoch seconds). */
export interface AuthMethodReference {
  method: string;
  timestamp: number;
}

export type AuthenticatorAssuranceLevel = 'aal1' | 'aal2';

/**
 * The authenticated caller, attached to every request by the API's AuthGuard (Plan 01 §6.3).
 * `userId` is the Supabase `sub` = `users.id`. Contact verification comes from `users`
 * (copied from `auth.users`), never from JWT metadata.
 */
export interface AuthenticatedActor {
  userId: string;
  authSubjectId: string;
  sessionId: string | null;
  aal: AuthenticatorAssuranceLevel;
  amr: readonly AuthMethodReference[];
  /** `aal === 'aal2'`. */
  mfaVerified: boolean;
  /** A verified TOTP factor exists (`auth.mfa_factors`). */
  mfaEnrolled: boolean;
  email: string | null;
  emailVerified: boolean;
  phone: string | null;
  phoneVerified: boolean;
  /** False until `POST /v1/me/bootstrap` created the `users` row. */
  provisioned: boolean;
  /** Required Terms/Privacy consent missing or outdated. */
  needsConsent: boolean;
  status: UserStatus | null;
  primaryIntent: UserIntent | null;
  sellerAccessGranted: boolean;
  platformRoles: readonly PlatformRole[];
  platformPermissions: readonly PlatformPermission[];
  /** JWT `iat`, epoch seconds. */
  issuedAt: number;
}

/** Resolved by TenantContextGuard from `X-Organisation-Id` (or `:organisationId`). */
export interface TenantContext {
  organisationId: string;
  membershipId: string;
  userId: string;
  role: OrganisationRole;
  permissions: readonly Permission[];
}

export const nowEpochSeconds = (): number => Math.floor(Date.now() / 1000);

/** Newest `amr` timestamp for a method (or any method when omitted). */
export function newestAuthTimestamp(amr: readonly AuthMethodReference[], method?: string): number | null {
  let newest: number | null = null;
  for (const entry of amr) {
    if (method !== undefined && entry.method !== method) continue;
    if (newest === null || entry.timestamp > newest) newest = entry.timestamp;
  }
  return newest;
}

/**
 * Step-up (Plan 01 §7.2): `aal2` and the newest `totp` amr entry is no older than `maxAgeSec`.
 */
export function isStepUpSatisfied(
  actor: Pick<AuthenticatedActor, 'aal' | 'amr'>,
  nowSec: number = nowEpochSeconds(),
  maxAgeSec: number = DEFAULT_STEP_UP_MAX_AGE_SEC,
): boolean {
  if (actor.aal !== 'aal2') return false;
  const totpAt = newestAuthTimestamp(actor.amr, 'totp');
  return totpAt !== null && totpAt >= nowSec - maxAgeSec && totpAt <= nowSec + 60;
}

/** Recent primary auth (any method) for buyer-sensitive actions (`RecentAuthGuard`). */
export function isRecentlyAuthenticated(
  actor: Pick<AuthenticatedActor, 'amr'>,
  nowSec: number = nowEpochSeconds(),
  maxAgeSec: number = DEFAULT_RECENT_AUTH_MAX_AGE_SEC,
): boolean {
  const newest = newestAuthTimestamp(actor.amr);
  return newest !== null && newest >= nowSec - maxAgeSec && newest <= nowSec + 60;
}

export function hasTenantPermission(tenant: Pick<TenantContext, 'permissions'>, permission: Permission): boolean {
  return tenant.permissions.includes(permission);
}

export function isStaff(actor: Pick<AuthenticatedActor, 'platformRoles'>): boolean {
  return actor.platformRoles.length > 0;
}

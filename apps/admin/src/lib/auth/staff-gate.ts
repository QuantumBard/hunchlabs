import type { PlatformPermission } from '@hunchlabs/auth';
import type { MeDto, PlatformRole } from '@hunchlabs/contracts';

/**
 * The admin console's server-side gate (Plan 01 §7.3, T16). Pure, so tests pin the rules, in order:
 * staff Workspace e-mail (STAFF_EMAIL_DOMAINS) → allowed sign-in method (Google; e-mail OTP only
 * in local dev) → session within 12 h → API reachable → provisioned and consented → an active
 * platform role → aal2 (forced TOTP enrolment when no factor exists). Nothing loads until `ok`.
 */

export interface GateClaims {
  sub: string;
  email: string | null;
  aal: string;
  /** JWT `amr`; `timestamp` in epoch seconds. */
  amr: ReadonlyArray<{ method: string; timestamp: number }>;
}

export interface StaffGateInput {
  claims: GateClaims | null;
  /** Supabase `getAuthenticatorAssuranceLevel().nextLevel`: `aal2` when a verified factor exists. */
  nextLevel: string | null;
  /** `GET /v1/me` with the session's token, or `'error'` when the API could not be reached. */
  me: MeDto | 'error' | null;
  staffDomains: readonly string[];
  allowedSignInMethods: readonly string[];
  nowSec: number;
  maxAgeSec: number;
}

export type ForbiddenReason = 'domain' | 'sign-in-method' | 'no-role';

export interface StaffContext {
  userId: string;
  email: string | null;
  roles: PlatformRole[];
  permissions: PlatformPermission[];
  sessionStartedAtSec: number | null;
}

export type StaffGateResult =
  | { kind: 'signed-out' }
  | { kind: 'forbidden'; reason: ForbiddenReason }
  | { kind: 'session-expired' }
  | { kind: 'api-unavailable' }
  | { kind: 'activate'; step: 'bootstrap' | 'consent' }
  | { kind: 'mfa'; step: 'enrol' | 'challenge' }
  | { kind: 'ok'; staff: StaffContext };

export function emailDomain(email: string | null | undefined): string | null {
  const at = email?.lastIndexOf('@') ?? -1;
  return email && at > 0 ? email.slice(at + 1).toLowerCase() : null;
}

/** Fails closed: with no configured domains nobody is staff. */
export function isStaffEmail(email: string | null | undefined, staffDomains: readonly string[]): boolean {
  const domain = emailDomain(email);
  return domain !== null && staffDomains.includes(domain);
}

/** Oldest `amr` timestamp = the primary sign-in of this session. */
export function sessionStartSec(amr: GateClaims['amr']): number | null {
  let oldest: number | null = null;
  for (const entry of amr) {
    if (Number.isFinite(entry.timestamp) && (oldest === null || entry.timestamp < oldest)) oldest = entry.timestamp;
  }
  return oldest;
}

export function signInMethodAllowed(amr: GateClaims['amr'], allowed: readonly string[]): boolean {
  return amr.some((entry) => allowed.includes(entry.method));
}

export function evaluateStaffGate(input: StaffGateInput): StaffGateResult {
  const { claims } = input;
  if (!claims) return { kind: 'signed-out' };
  if (!isStaffEmail(claims.email, input.staffDomains)) return { kind: 'forbidden', reason: 'domain' };
  if (!signInMethodAllowed(claims.amr, input.allowedSignInMethods)) return { kind: 'forbidden', reason: 'sign-in-method' };

  const startedAt = sessionStartSec(claims.amr);
  if (startedAt === null || input.nowSec - startedAt > input.maxAgeSec) return { kind: 'session-expired' };

  if (input.me === 'error' || input.me === null) return { kind: 'api-unavailable' };
  if (!input.me.provisioned) return { kind: 'activate', step: 'bootstrap' };
  if (input.me.needsConsent) return { kind: 'activate', step: 'consent' };
  if (input.me.platform.roles.length === 0) return { kind: 'forbidden', reason: 'no-role' };

  if (claims.aal !== 'aal2') return { kind: 'mfa', step: input.nextLevel === 'aal2' ? 'challenge' : 'enrol' };

  return {
    kind: 'ok',
    staff: {
      userId: claims.sub,
      email: claims.email,
      roles: [...input.me.platform.roles],
      permissions: input.me.platform.permissions as PlatformPermission[],
      sessionStartedAtSec: startedAt,
    },
  };
}

/** Where each non-ok gate result sends the browser. */
export function gateRedirect(result: Exclude<StaffGateResult, { kind: 'ok' }>, nextPath: string): string {
  const next = encodeURIComponent(safeNextPath(nextPath));
  switch (result.kind) {
    case 'signed-out':
      return `/sign-in?next=${next}`;
    case 'forbidden':
      return `/auth/sign-out?reason=${result.reason}`;
    case 'session-expired':
      return '/auth/sign-out?reason=expired';
    case 'api-unavailable':
      return `/unavailable?next=${next}`;
    case 'activate':
      return `/activate?next=${next}`;
    case 'mfa':
      return `/mfa?next=${next}`;
  }
}

const GATE_PATHS = /^\/(sign-in|auth(\/|$)|mfa|forbidden|activate|unavailable)/;

/** Same-origin relative paths only (no `//host`, `/\host` or schemes); gate pages fall back to `/`. */
export function safeNextPath(path: string | null | undefined): string {
  if (!path || !path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\')) return '/';
  if (/[\u0000-\u001f]/.test(path) || GATE_PATHS.test(path)) return '/';
  return path;
}

import type { AuthMethodReference } from '@hunchlabs/auth';
import { STAFF_SESSION_LIMITS } from '@hunchlabs/contracts';

/**
 * Staff session limits (Plan 01 §4.4, §7.3): the API rejects staff requests once the session is
 * older than 12 h or has been idle for more than 60 min. The project-wide Supabase time-box
 * cannot tell staff from buyers, so the API enforces it.
 */
export interface StaffSessionLimits {
  maxAgeSec: number;
  idleSec: number;
}

export const DEFAULT_STAFF_SESSION_LIMITS: StaffSessionLimits = { ...STAFF_SESSION_LIMITS };

export type StaffSessionVerdict = 'OK' | 'STAFF_SESSION_MAX_AGE' | 'STAFF_SESSION_IDLE' | 'STAFF_SIGN_IN_METHOD';

/**
 * Plan 01 §7.3: staff sign in with Google only. Hosted environments refuse staff sessions whose
 * primary sign-in was not Google OAuth (`amr` method `oauth`), e.g. an e-mail OTP session minted
 * against the shared Supabase project. Local and CI also accept e-mail OTP (the local stack has
 * Google turned off).
 */
export const HOSTED_STAFF_SIGN_IN_METHODS: readonly string[] = ['oauth'];

export function staffSignInMethodAllowed(amr: readonly AuthMethodReference[], hosted: boolean): boolean {
  if (!hosted) return true;
  return amr.some((entry) => HOSTED_STAFF_SIGN_IN_METHODS.includes(entry.method));
}

export interface StaffSessionFacts {
  /** Epoch seconds the session began (`auth.sessions.created_at`, else the oldest `amr` entry). */
  startedAtSec: number | null;
  /** Epoch seconds of the last token refresh (`auth.sessions.refreshed_at`), when known. */
  lastActiveAtSec: number | null;
}

/** Oldest `amr` timestamp = when the primary sign-in of this session happened. */
export function sessionStartFromAmr(amr: readonly AuthMethodReference[]): number | null {
  let oldest: number | null = null;
  for (const entry of amr) {
    if (typeof entry.timestamp !== 'number') continue;
    if (oldest === null || entry.timestamp < oldest) oldest = entry.timestamp;
  }
  return oldest;
}

export function evaluateStaffSession(facts: StaffSessionFacts, nowSec: number, limits: StaffSessionLimits = DEFAULT_STAFF_SESSION_LIMITS): StaffSessionVerdict {
  if (facts.startedAtSec !== null && nowSec - facts.startedAtSec > limits.maxAgeSec) return 'STAFF_SESSION_MAX_AGE';
  if (facts.lastActiveAtSec !== null && nowSec - facts.lastActiveAtSec > limits.idleSec) return 'STAFF_SESSION_IDLE';
  return 'OK';
}

export function sessionExpiresAtSec(facts: StaffSessionFacts, limits: StaffSessionLimits = DEFAULT_STAFF_SESSION_LIMITS): number | null {
  return facts.startedAtSec === null ? null : facts.startedAtSec + limits.maxAgeSec;
}

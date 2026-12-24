/**
 * Staff session limits in the admin app (Plan 01 §7.3: 12 h absolute, 60 min idle). The API
 * enforces both too; the app enforces idleness itself because the API only sees token refreshes.
 * Pure so middleware, the idle watcher and tests share the rules.
 */

/** httpOnly, SameSite=Strict cookie holding the epoch second of the last staff request. */
export const ACTIVITY_COOKIE = 'hl_admin_seen';
/** Supabase auth cookie name for the admin origin (keeps it apart from the web app on localhost). */
export const ADMIN_AUTH_COOKIE = 'hl-admin-auth';
/** A brand-new session may arrive before the activity cookie is set (sign-in callback race). */
export const FRESH_SESSION_GRACE_SEC = 300;
/** The idle watcher pings at most this often while the staff member is active. */
export const HEARTBEAT_INTERVAL_MS = 5 * 60 * 1000;

export type ActivityVerdict = 'active' | 'idle' | 'max-age';

export interface ActivityInput {
  nowSec: number;
  lastSeenSec: number | null;
  sessionStartSec: number | null;
  idleSec: number;
  maxAgeSec: number;
}

export function evaluateActivity(input: ActivityInput): ActivityVerdict {
  const { nowSec, lastSeenSec, sessionStartSec, idleSec, maxAgeSec } = input;
  if (sessionStartSec === null || nowSec - sessionStartSec > maxAgeSec) return 'max-age';
  if (lastSeenSec === null) return nowSec - sessionStartSec <= FRESH_SESSION_GRACE_SEC ? 'active' : 'idle';
  if (lastSeenSec > nowSec + 60) return 'idle';
  return nowSec - lastSeenSec > idleSec ? 'idle' : 'active';
}

export function parseEpochSeconds(value: string | undefined | null): number | null {
  if (!value || !/^\d{9,11}$/.test(value)) return null;
  return Number(value);
}

/** Prefetches and background RSC fetches are not staff activity. */
export function isPrefetchRequest(headers: { get(name: string): string | null }): boolean {
  return (
    headers.get('next-router-prefetch') !== null ||
    headers.get('purpose') === 'prefetch' ||
    (headers.get('sec-purpose') ?? '').includes('prefetch')
  );
}

/** Client idle watcher: sign out once the last input is older than the idle limit. */
export function idleExpired(lastInputMs: number, nowMs: number, idleSec: number): boolean {
  return nowMs - lastInputMs >= idleSec * 1000;
}

export function heartbeatDue(lastHeartbeatMs: number, lastInputMs: number, nowMs: number): boolean {
  return lastInputMs > lastHeartbeatMs && nowMs - lastHeartbeatMs >= HEARTBEAT_INTERVAL_MS;
}

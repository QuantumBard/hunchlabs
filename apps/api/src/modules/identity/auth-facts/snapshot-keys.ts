import type { VerifiedAccessToken } from '../jwt/supabase-jwt.verifier';

/**
 * Auth snapshots are cached per access token, not per user: the client refreshes its token right
 * after a contact change or MFA enrolment, and the new token (new `iat`) must see that change at
 * once instead of a snapshot cached up to SESSION_CACHE_TTL_SEC earlier.
 */
export function tokenSnapshotKey(token: Pick<VerifiedAccessToken, 'sub' | 'sessionId' | 'issuedAt'>): string {
  return `${token.sub}:${token.sessionId ?? '-'}:${token.issuedAt}`;
}

/** Out-of-request lookups (risk engine, admin) by user id. */
export function userSnapshotKey(userId: string): string {
  return `user:${userId}`;
}

/** Every cached snapshot of `userId`, per-token and per-user. */
export function isSnapshotKeyOf(userId: string): (key: string) => boolean {
  return (key) => key === userSnapshotKey(userId) || key.startsWith(`${userId}:`);
}

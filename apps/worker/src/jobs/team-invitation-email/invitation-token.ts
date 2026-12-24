import { createHmac, hkdfSync } from 'node:crypto';

/**
 * Invitation link token, derived exactly like the API (apps/api/src/modules/identity/team/
 * invitation-token.ts): base64url(HMAC-SHA256(HKDF(ENCRYPTION_KEY, 'hunchlabs',
 * 'hunchlabs/invitation-token/v1'), `${invitationId}:${sendCount}`)). The database keeps only
 * SHA-256(token); both test suites pin the same vector.
 */
export const INVITATION_TOKEN_HKDF_INFO = 'hunchlabs/invitation-token/v1';

export function invitationTokenKey(encryptionKey: string): Buffer {
  return Buffer.from(hkdfSync('sha256', encryptionKey, 'hunchlabs', INVITATION_TOKEN_HKDF_INFO, 32));
}

export function deriveInvitationToken(key: Buffer, invitationId: string, sendCount: number): string {
  return createHmac('sha256', key).update(`${invitationId.toLowerCase()}:${sendCount}`).digest('base64url');
}

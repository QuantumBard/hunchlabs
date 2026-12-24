import { createHash, createHmac, hkdfSync } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import type { ApiEnv } from '@hunchlabs/config';

import { API_ENV } from '../../../config/api-config.module';

/**
 * Invitation link tokens (Plan 01 §5.3). Only `SHA-256(token)` is stored (`invitations.token_hash`).
 * The token is 32 bytes of HMAC-SHA256 output keyed by an HKDF derivation of ENCRYPTION_KEY over
 * `invitationId:sendCount`, so the worker can rebuild the e-mail link from the row without the raw
 * token ever being persisted or put in an outbox payload. A resend increments `sendCount`, which
 * rotates the token and invalidates the old link.
 *
 * Keep in sync with `apps/worker/src/jobs/team-invitation-email/invitation-token.ts`; both test
 * suites pin the same vector (`INVITATION_TOKEN_TEST_VECTOR`).
 */
export const INVITATION_TOKEN_HKDF_INFO = 'hunchlabs/invitation-token/v1';

export function invitationTokenKey(encryptionKey: string): Buffer {
  return Buffer.from(hkdfSync('sha256', encryptionKey, 'hunchlabs', INVITATION_TOKEN_HKDF_INFO, 32));
}

export function deriveInvitationToken(key: Buffer, invitationId: string, sendCount: number): string {
  return createHmac('sha256', key).update(`${invitationId.toLowerCase()}:${sendCount}`).digest('base64url');
}

export function hashInvitationToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** Shape check before any database lookup (43 base64url characters). */
export function isWellFormedInvitationToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

@Injectable()
export class InvitationTokens {
  private readonly key: Buffer;

  constructor(@Inject(API_ENV) env: Pick<ApiEnv, 'ENCRYPTION_KEY'>) {
    this.key = invitationTokenKey(env.ENCRYPTION_KEY);
  }

  issue(invitationId: string, sendCount: number): { token: string; tokenHash: string } {
    const token = deriveInvitationToken(this.key, invitationId, sendCount);
    return { token, tokenHash: hashInvitationToken(token) };
  }
}

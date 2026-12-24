import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Standard Webhooks verification (https://www.standardwebhooks.com), used by Supabase Auth HTTP
 * hooks (Plan 01 §3.1). Signed content is `${webhook-id}.${webhook-timestamp}.${raw body}`, HMAC-SHA256
 * with the base64-decoded secret; `webhook-signature` is a space-separated list of `v1,<base64>`.
 */

export type WebhookRejectionReason = 'NO_SECRET' | 'MISSING_HEADERS' | 'BAD_TIMESTAMP' | 'STALE' | 'BAD_SIGNATURE';

export class WebhookVerificationError extends Error {
  constructor(
    readonly reason: WebhookRejectionReason,
    message: string,
  ) {
    super(message);
    this.name = 'WebhookVerificationError';
  }
}

export interface StandardWebhookHeaders {
  id: string | undefined;
  timestamp: string | undefined;
  signature: string | undefined;
}

/** Default tolerance for `webhook-timestamp` drift in either direction (replay window). */
export const WEBHOOK_TOLERANCE_SEC = 300;

const SECRET_PREFIX = /^(?:v1,)?whsec_/;

/**
 * Parses one or more secrets. Supabase shows them as `v1,whsec_<base64>`; several (rotation) may be
 * joined with `|` or whitespace. Throws when a value is not valid base64 or too short.
 */
export function parseWebhookSecrets(value: string | undefined | null): Buffer[] {
  if (!value) return [];
  return value
    .split(/[|\s]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map((part) => {
      const encoded = part.replace(SECRET_PREFIX, '');
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new Error('Webhook secret is not base64');
      const key = Buffer.from(encoded, 'base64');
      if (key.length < 16) throw new Error('Webhook secret is too short');
      return key;
    });
}

export function signStandardWebhook(secret: Buffer, id: string, timestampSec: number, payload: Buffer | string): string {
  const body = typeof payload === 'string' ? payload : payload.toString('utf8');
  const digest = createHmac('sha256', secret).update(`${id}.${timestampSec}.${body}`).digest('base64');
  return `v1,${digest}`;
}

/**
 * Verifies headers + raw body against any of `secrets`. Returns the webhook id and timestamp; throws
 * `WebhookVerificationError` otherwise. Never compares with `===` (timing-safe only).
 */
export function verifyStandardWebhook(
  secrets: readonly Buffer[],
  headers: StandardWebhookHeaders,
  payload: Buffer,
  nowSec: number = Math.floor(Date.now() / 1000),
  toleranceSec: number = WEBHOOK_TOLERANCE_SEC,
): { id: string; timestampSec: number } {
  if (secrets.length === 0) throw new WebhookVerificationError('NO_SECRET', 'No webhook secret is configured');
  const id = headers.id?.trim();
  const timestamp = headers.timestamp?.trim();
  const signature = headers.signature?.trim();
  if (!id || !timestamp || !signature || id.length > 256) {
    throw new WebhookVerificationError('MISSING_HEADERS', 'Missing webhook-id, webhook-timestamp or webhook-signature');
  }
  if (!/^\d{1,12}$/.test(timestamp)) throw new WebhookVerificationError('BAD_TIMESTAMP', 'webhook-timestamp is not a number');
  const timestampSec = Number(timestamp);
  if (Math.abs(nowSec - timestampSec) > toleranceSec) {
    throw new WebhookVerificationError('STALE', 'webhook-timestamp is outside the tolerance window');
  }

  const offered = signature
    .split(' ')
    .map((entry) => entry.trim())
    .filter((entry) => entry.startsWith('v1,'))
    .map((entry) => Buffer.from(entry.slice(3), 'base64'));

  for (const secret of secrets) {
    const expected = Buffer.from(signStandardWebhook(secret, id, timestampSec, payload).slice(3), 'base64');
    if (offered.some((candidate) => candidate.length === expected.length && timingSafeEqual(candidate, expected))) {
      return { id, timestampSec };
    }
  }
  throw new WebhookVerificationError('BAD_SIGNATURE', 'Webhook signature does not match');
}

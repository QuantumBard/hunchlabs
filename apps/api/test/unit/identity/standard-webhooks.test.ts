import { describe, expect, it } from 'vitest';

import {
  parseWebhookSecrets,
  signStandardWebhook,
  verifyStandardWebhook,
  WebhookVerificationError,
} from '../../../src/modules/identity/sms/standard-webhooks';

const SECRET_TEXT = `v1,whsec_${Buffer.from('a-test-only-send-sms-hook-secret-0123456789').toString('base64')}`;
const [SECRET] = parseWebhookSecrets(SECRET_TEXT) as [Buffer];
const body = Buffer.from(JSON.stringify({ user: { id: 'u' }, sms: { otp: '123456' } }));
const now = 1_798_100_000;

function headers(overrides: Partial<{ id: string; timestamp: string; signature: string }> = {}) {
  const id = overrides.id ?? 'msg_2abc';
  const timestamp = overrides.timestamp ?? String(now);
  return { id, timestamp, signature: overrides.signature ?? signStandardWebhook(SECRET, id, Number(timestamp), body) };
}

function rejection(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    if (error instanceof WebhookVerificationError) return error.reason;
    throw error;
  }
  return 'ACCEPTED';
}

describe('Standard Webhooks verification (Send SMS hook)', () => {
  it('accepts a correctly signed payload and returns the webhook id', () => {
    expect(verifyStandardWebhook([SECRET], headers(), body, now)).toEqual({ id: 'msg_2abc', timestampSec: now });
  });

  it('accepts when any of several space-separated signatures matches', () => {
    const good = headers().signature;
    expect(verifyStandardWebhook([SECRET], headers({ signature: `v1,AAAA ${good}` }), body, now).id).toBe('msg_2abc');
  });

  it('rejects a tampered body, a wrong secret and unsupported signature versions', () => {
    expect(rejection(() => verifyStandardWebhook([SECRET], headers(), Buffer.from('{"user":{}}'), now))).toBe('BAD_SIGNATURE');
    const [other] = parseWebhookSecrets(`whsec_${Buffer.from('another-secret-another-secret-0000').toString('base64')}`) as [Buffer];
    expect(rejection(() => verifyStandardWebhook([other], headers(), body, now))).toBe('BAD_SIGNATURE');
    const v2 = headers().signature.replace(/^v1,/, 'v2,');
    expect(rejection(() => verifyStandardWebhook([SECRET], headers({ signature: v2 }), body, now))).toBe('BAD_SIGNATURE');
  });

  it('rejects stale or future timestamps outside the 5-minute window', () => {
    expect(rejection(() => verifyStandardWebhook([SECRET], headers({ timestamp: String(now - 301) }), body, now))).toBe('STALE');
    expect(rejection(() => verifyStandardWebhook([SECRET], headers({ timestamp: String(now + 301) }), body, now))).toBe('STALE');
    expect(verifyStandardWebhook([SECRET], headers({ timestamp: String(now - 299) }), body, now).id).toBe('msg_2abc');
  });

  it('rejects missing headers, non-numeric timestamps and a missing secret', () => {
    expect(rejection(() => verifyStandardWebhook([SECRET], { id: undefined, timestamp: String(now), signature: 'v1,x' }, body, now))).toBe('MISSING_HEADERS');
    expect(rejection(() => verifyStandardWebhook([SECRET], headers({ timestamp: '17981e5' }), body, now))).toBe('BAD_TIMESTAMP');
    expect(rejection(() => verifyStandardWebhook([], headers(), body, now))).toBe('NO_SECRET');
  });

  it('accepts a rotated secret list', () => {
    const [old] = parseWebhookSecrets(`v1,whsec_${Buffer.from('the-previous-hook-secret-00000000').toString('base64')}`) as [Buffer];
    const rotated = parseWebhookSecrets(`v1,whsec_${Buffer.from('the-previous-hook-secret-00000000').toString('base64')} ${SECRET_TEXT}`);
    expect(rotated).toHaveLength(2);
    const id = 'msg_old';
    const signature = signStandardWebhook(old, id, now, body);
    expect(verifyStandardWebhook(rotated, { id, timestamp: String(now), signature }, body, now).id).toBe(id);
  });

  it('parses Supabase secret formats and refuses malformed ones', () => {
    expect(parseWebhookSecrets(undefined)).toEqual([]);
    expect(parseWebhookSecrets(SECRET_TEXT)[0]?.equals(SECRET)).toBe(true);
    expect(parseWebhookSecrets(SECRET_TEXT.replace('v1,', ''))[0]?.equals(SECRET)).toBe(true);
    expect(() => parseWebhookSecrets('v1,whsec_not*base64')).toThrow(/base64/);
    expect(() => parseWebhookSecrets(`v1,whsec_${Buffer.from('short').toString('base64')}`)).toThrow(/too short/);
  });
});

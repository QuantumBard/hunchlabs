import { randomUUID } from 'node:crypto';

import type { ApiEnv } from '@hunchlabs/config';
import { describe, expect, it } from 'vitest';

import type { PiiHasher } from '../../../src/infrastructure/platform/pii-hasher.service';
import type { PrismaService } from '../../../src/infrastructure/prisma/prisma.service';
import { MockSmsProvider } from '../../../src/modules/identity/sms/mock-sms.provider';
import { hookTargetPhone, normaliseHookPhone, SmsHookService } from '../../../src/modules/identity/sms/sms-hook.service';
import { maskPhone, SmsProviderError, type SmsProviderPort } from '../../../src/modules/identity/sms/sms-provider.port';
import { evaluateCaps, InMemorySmsSendLog } from '../../../src/modules/identity/sms/sms-send-log';
import { parseWebhookSecrets, signStandardWebhook } from '../../../src/modules/identity/sms/standard-webhooks';

const SECRET_TEXT = `v1,whsec_${Buffer.from('unit-test-send-sms-hook-secret-0123456789').toString('base64')}`;
const [SECRET] = parseWebhookSecrets(SECRET_TEXT) as [Buffer];
const USER_ID = '6e0ca185-d09a-42c3-9694-3b4526226a3b';
const T0 = new Date('2026-12-24T10:00:00Z');

const env = (overrides: Partial<ApiEnv> = {}) =>
  ({
    SEND_SMS_HOOK_SECRET: SECRET_TEXT,
    SMS_OTP_PER_PHONE_HOURLY_CAP: 5,
    SMS_OTP_PER_PHONE_DAILY_CAP: 10,
    SMS_OTP_DAILY_BUDGET: 2000,
    ...overrides,
  }) as ApiEnv;

const hasher = { hash: (value: string) => `h:${value}` } as unknown as PiiHasher;

function setup(options: { provider?: SmsProviderPort; env?: Partial<ApiEnv>; knownNumber?: boolean } = {}) {
  const provider = options.provider ?? new MockSmsProvider({ recordCodes: true, now: () => T0 });
  const log = new InMemorySmsSendLog();
  const prisma = { user: { count: async () => (options.knownNumber ? 1 : 0) } } as unknown as PrismaService;
  const service = new SmsHookService(env(options.env), provider, log, hasher, prisma);
  return { service, provider, log };
}

function delivery(payload: unknown, at: Date = T0, id = `msg_${randomUUID()}`) {
  const raw = Buffer.from(JSON.stringify(payload));
  const timestamp = Math.floor(at.getTime() / 1000);
  return { headers: { id, timestamp: String(timestamp), signature: signStandardWebhook(SECRET, id, timestamp, raw) }, raw, id };
}

const payloadFor = (phone: string, otp = '482913') => ({ user: { id: USER_ID, phone }, sms: { otp } });
const minutes = (n: number) => new Date(T0.getTime() + n * 60_000);

describe('Send SMS hook service', () => {
  it('sends a code to an Indian mobile and answers 200 {}', async () => {
    const { service, provider } = setup();
    const { headers, raw } = delivery(payloadFor('919876543210'));
    await expect(service.handle(headers, raw, T0)).resolves.toEqual({ status: 200, body: {} });
    expect((provider as MockSmsProvider).latestFor('+919876543210')?.otp).toBe('482913');
  });

  it('refuses non-Indian and landline numbers with a user-facing hook error (HTTP 200)', async () => {
    const { service } = setup();
    for (const phone of ['14155550100', '911123456789', '915876543210']) {
      const { headers, raw } = delivery(payloadFor(phone));
      const reply = await service.handle(headers, raw, T0);
      expect(reply.status).toBe(200);
      expect(reply.body).toMatchObject({ error: { http_code: 400 } });
    }
  });

  it('answers 401 for a bad signature and 503 when no secret is configured', async () => {
    const { service } = setup();
    const { headers, raw } = delivery(payloadFor('919876543210'));
    expect((await service.handle({ ...headers, signature: 'v1,AAAA' }, raw, T0)).status).toBe(401);
    const unconfigured = setup({ env: { SEND_SMS_HOOK_SECRET: undefined } });
    expect((await unconfigured.service.handle(headers, raw, T0)).status).toBe(503);
  });

  it('is idempotent on webhook-id: a retried delivery is not sent twice', async () => {
    let sends = 0;
    const provider: SmsProviderPort = { name: 'mock', sendOtp: async () => ({ providerMessageId: `m${++sends}` }) };
    const { service } = setup({ provider });
    const { headers, raw } = delivery(payloadFor('919876543210'));
    await service.handle(headers, raw, T0);
    await expect(service.handle(headers, raw, minutes(1))).resolves.toEqual({ status: 200, body: {} });
    expect(sends).toBe(1);
  });

  it('caps a phone at 5 codes per hour and 10 per day, with retry hints', async () => {
    const { service } = setup();
    for (let i = 0; i < 5; i += 1) {
      const { headers, raw } = delivery(payloadFor('919876543210'), minutes(i));
      expect((await service.handle(headers, raw, minutes(i))).body).toEqual({});
    }
    const sixth = delivery(payloadFor('919876543210'), minutes(5));
    const blocked = await service.handle(sixth.headers, sixth.raw, minutes(5));
    expect(blocked.status).toBe(200);
    expect(blocked.body).toMatchObject({ error: { http_code: 429, retry_after_sec: 55 * 60 } });

    // Other numbers are unaffected.
    const other = delivery(payloadFor('919876543211'), minutes(5));
    expect((await service.handle(other.headers, other.raw, minutes(5))).body).toEqual({});

    // After the hour, five more fit; the 11th of the day is refused.
    for (let i = 0; i < 5; i += 1) {
      const at = minutes(61 + i);
      const { headers, raw } = delivery(payloadFor('919876543210'), at);
      expect((await service.handle(headers, raw, at)).body).toEqual({});
    }
    const eleventh = delivery(payloadFor('919876543210'), minutes(130));
    expect((await service.handle(eleventh.headers, eleventh.raw, minutes(130))).body).toMatchObject({ error: { http_code: 429 } });
  });

  it('opens the budget breaker for new numbers but still serves verified numbers', async () => {
    const strangers = setup({ env: { SMS_OTP_DAILY_BUDGET: 1 } });
    const first = delivery(payloadFor('919876543210'));
    expect((await strangers.service.handle(first.headers, first.raw, T0)).body).toEqual({});
    const second = delivery(payloadFor('919876543211'));
    expect((await strangers.service.handle(second.headers, second.raw, T0)).body).toMatchObject({ error: { http_code: 429 } });

    const known = setup({ env: { SMS_OTP_DAILY_BUDGET: 1 }, knownNumber: true });
    const a = delivery(payloadFor('919876543210'));
    await known.service.handle(a.headers, a.raw, T0);
    const b = delivery(payloadFor('919876543211'));
    expect((await known.service.handle(b.headers, b.raw, T0)).body).toEqual({});
  });

  it('asks Supabase to retry (503 + retry-after) when the provider is unavailable, then sends on retry', async () => {
    let calls = 0;
    const provider: SmsProviderPort = {
      name: 'msg91',
      sendOtp: async () => {
        calls += 1;
        if (calls === 1) throw new SmsProviderError('MSG91 responded 502', true, 502);
        return { providerMessageId: 'ok' };
      },
    };
    const { service, log } = setup({ provider });
    const { headers, raw } = delivery(payloadFor('919876543210'));
    const first = await service.handle(headers, raw, T0);
    expect(first).toMatchObject({ status: 503, retryAfterSec: 2 });
    const retry = await service.handle(headers, raw, T0);
    expect(retry).toEqual({ status: 200, body: {} });
    expect(await log.countSentForUser(USER_ID, new Date(0))).toBe(1);
  });

  it('reports a non-retryable provider rejection to the user without retrying', async () => {
    const provider: SmsProviderPort = {
      name: 'msg91',
      sendOtp: async () => {
        throw new SmsProviderError('MSG91 rejected the message', false, 400);
      },
    };
    const { service } = setup({ provider });
    const { headers, raw } = delivery(payloadFor('919876543210'));
    const reply = await service.handle(headers, raw, T0);
    expect(reply.status).toBe(200);
    expect(reply.body).toMatchObject({ error: { http_code: 500 } });
  });

  it('rejects malformed payloads with 400', async () => {
    const { service } = setup();
    const { headers, raw } = delivery({ user: { id: 'not-a-uuid' }, sms: { otp: '1' } });
    expect((await service.handle(headers, raw, T0)).status).toBe(400);
  });
});

describe('SMS hook helpers', () => {
  it('normalises Supabase phone digits to E.164 and keeps only +91 mobiles', () => {
    expect(normaliseHookPhone('919876543210')).toBe('+919876543210');
    expect(normaliseHookPhone('+91 98765-43210')).toBe('+919876543210');
    expect(normaliseHookPhone('911123456789')).toBeNull();
    expect(normaliseHookPhone('447700900123')).toBeNull();
    expect(normaliseHookPhone(null)).toBeNull();
  });

  it('targets the pending number for phone-change codes', () => {
    expect(hookTargetPhone({ user: { id: USER_ID, phone: '919000000001', phone_change: '919876543210' }, sms: { otp: '1234', sms_type: 'phone_change' } })).toBe(
      '919876543210',
    );
    expect(hookTargetPhone({ user: { id: USER_ID, phone: '919000000001' }, sms: { otp: '1234' } })).toBe('919000000001');
    expect(hookTargetPhone({ user: { id: USER_ID, phone: '' , phone_change: '919876543210' }, sms: { otp: '1234', phone: '919811111111' } })).toBe('919811111111');
  });

  it('evaluates caps from send times', () => {
    const policy = { perPhoneHourly: 2, perPhoneDaily: 3, dailyBudget: 100 };
    expect(evaluateCaps([minutes(0)], 1, minutes(1), policy)).toBeNull();
    expect(evaluateCaps([minutes(0), minutes(10)], 2, minutes(20), policy)).toEqual({ reason: 'PHONE_HOURLY_CAP', retryAfterSec: 40 * 60 });
    expect(evaluateCaps([minutes(0), minutes(70), minutes(140)], 3, minutes(150), policy)?.reason).toBe('PHONE_DAILY_CAP');
    expect(evaluateCaps([], 100, minutes(0), policy)?.reason).toBe('DAILY_BUDGET');
  });

  it('masks phone numbers for logs', () => {
    expect(maskPhone('+919876543210')).toBe('+91 98••••••10');
  });

  it('never records codes in hosted environments', async () => {
    const provider = new MockSmsProvider({ recordCodes: false });
    await provider.sendOtp({ phoneE164: '+919876543210', otp: '123456', idempotencyKey: 'k' });
    expect(provider.latestFor('+919876543210')).toBeNull();
  });
});

import { describe, expect, it, vi } from 'vitest';

import { ApiException } from '../../../src/common/errors/api.exception';
import type { PiiHasher } from '../../../src/infrastructure/platform/pii-hasher.service';
import { PublicFormProtection } from '../../../src/modules/growth/public-form/public-form-protection.service';
import { MemoryRateLimiter } from '../../../src/modules/growth/public-form/rate-limiter';
import { CloudflareTurnstileVerifier, DisabledTurnstileVerifier, TURNSTILE_SITEVERIFY_URL, type TurnstileVerifier } from '../../../src/modules/growth/public-form/turnstile';
import { requestedMarketingChannels } from '../../../src/modules/growth/services/waitlist.service';

const hasher = { hash: (value: string) => `h(${value})`, hashOptional: (value?: string | null) => (value ? `h(${value})` : null) } as unknown as PiiHasher;

function errorBody(error: unknown): { status: number; code: string; details: unknown } {
  expect(error).toBeInstanceOf(ApiException);
  const exception = error as ApiException;
  const body = exception.getResponse() as { code: string; details: unknown };
  return { status: exception.getStatus(), code: body.code, details: body.details };
}

describe('MemoryRateLimiter', () => {
  it('allows `limit` hits per sliding window and reports when to retry', async () => {
    let now = 0;
    const limiter = new MemoryRateLimiter(() => now);
    for (let i = 0; i < 3; i += 1) expect((await limiter.consume('k', 3, 60)).allowed).toBe(true);
    expect(await limiter.consume('k', 3, 60)).toEqual({ allowed: false, retryAfterSec: 60 });
    now = 30_000;
    expect(await limiter.consume('k', 3, 60)).toEqual({ allowed: false, retryAfterSec: 30 });
    now = 60_001;
    expect((await limiter.consume('k', 3, 60)).allowed).toBe(true);
    expect((await limiter.consume('other', 3, 60)).allowed).toBe(true);
  });

  it('bounds memory by evicting the oldest key', async () => {
    const limiter = new MemoryRateLimiter(() => 0, 2);
    await limiter.consume('a', 1, 60);
    await limiter.consume('b', 1, 60);
    await limiter.consume('c', 1, 60);
    expect((await limiter.consume('a', 1, 60)).allowed).toBe(true);
  });
});

describe('CloudflareTurnstileVerifier', () => {
  it('posts the secret, token and IP to siteverify and checks the action', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => ({ success: true, action: 'waitlist' }) }));
    const verifier = new CloudflareTurnstileVerifier('secret-key', fetchImpl);
    expect(await verifier.verify({ token: 'tok', remoteIp: '203.0.113.9', expectedAction: 'waitlist' })).toBe(true);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, { body: string; method: string }];
    expect(url).toBe(TURNSTILE_SITEVERIFY_URL);
    expect(init.method).toBe('POST');
    expect(Object.fromEntries(new URLSearchParams(init.body))).toEqual({ secret: 'secret-key', response: 'tok', remoteip: '203.0.113.9' });
  });

  it('fails closed on a wrong action, unsuccessful result, HTTP error or network error', async () => {
    const make = (impl: () => Promise<{ ok: boolean; json(): Promise<unknown> }>) => new CloudflareTurnstileVerifier('s', impl);
    const input = { token: 'tok', expectedAction: 'waitlist' };
    expect(await make(async () => ({ ok: true, json: async () => ({ success: true, action: 'login' }) })).verify(input)).toBe(false);
    expect(await make(async () => ({ ok: true, json: async () => ({ success: false }) })).verify(input)).toBe(false);
    expect(await make(async () => ({ ok: false, json: async () => ({}) })).verify(input)).toBe(false);
    expect(await make(async () => Promise.reject(new Error('offline'))).verify(input)).toBe(false);
    expect(await make(async () => ({ ok: true, json: async () => ({ success: true }) })).verify({ ...input, token: '' })).toBe(false);
  });

  it('accepts everything when Turnstile is not configured', async () => {
    const verifier = new DisabledTurnstileVerifier();
    expect(verifier.enabled).toBe(false);
    expect(await verifier.verify()).toBe(true);
  });
});

describe('PublicFormProtection', () => {
  const limits = { perIp: { limit: 2, windowSec: 600 }, perContact: { limit: 1, windowSec: 86_400 } };

  it('throttles per IP before calling Turnstile', async () => {
    const turnstile: TurnstileVerifier = { enabled: true, verify: vi.fn(async () => true) };
    const protection = new PublicFormProtection(turnstile, new MemoryRateLimiter(() => 0), hasher);
    const check = (email: string) => protection.check({ action: 'waitlist', turnstileToken: 't', ip: '1.2.3.4', contacts: [email], ...limits });
    await check('a@x.in');
    await check('b@x.in');
    const error = await check('c@x.in').catch((caught: unknown) => caught);
    expect(errorBody(error)).toMatchObject({ status: 429, code: 'RATE_LIMITED', details: { retryAfterSec: 600 } });
    expect(turnstile.verify).toHaveBeenCalledTimes(2);
  });

  it('rejects a failed challenge with 403 CAPTCHA_FAILED', async () => {
    const protection = new PublicFormProtection({ enabled: true, verify: async () => false }, new MemoryRateLimiter(() => 0), hasher);
    const error = await protection.check({ action: 'waitlist', turnstileToken: 'bad', ip: '1.2.3.4', contacts: [], ...limits }).catch((caught: unknown) => caught);
    expect(errorBody(error)).toMatchObject({ status: 403, code: 'CAPTCHA_FAILED' });
  });

  it('throttles each contact by its keyed hash, never the raw value', async () => {
    const limiter = new MemoryRateLimiter(() => 0);
    const consume = vi.spyOn(limiter, 'consume');
    const protection = new PublicFormProtection(new DisabledTurnstileVerifier(), limiter, hasher);
    await protection.check({ action: 'waitlist', turnstileToken: 't', ip: '1.2.3.4', contacts: ['a@x.in', '+919876543210', 'a@x.in', null], ...limits });
    const keys = consume.mock.calls.map(([key]) => key);
    expect(keys).toEqual(['waitlist:ip:h(1.2.3.4)', 'waitlist:contact:h(a@x.in)', 'waitlist:contact:h(+919876543210)']);
    const error = await protection
      .check({ action: 'waitlist', turnstileToken: 't', ip: '5.6.7.8', contacts: ['a@x.in'], ...limits })
      .catch((caught: unknown) => caught);
    expect(errorBody(error).code).toBe('RATE_LIMITED');
  });
});

describe('requestedMarketingChannels', () => {
  const input = { role: 'BUYER' as const, noticeVersion: 'privacy-2026-12', turnstileToken: 't', marketingConsent: false };

  it('uses per-channel opt-ins when given, and only for contacts provided', () => {
    expect(requestedMarketingChannels({ ...input, email: 'a@x.in', phone: '+919876543210', consentChannels: { whatsapp: true } })).toEqual(['whatsapp']);
    expect(requestedMarketingChannels({ ...input, email: 'a@x.in', consentChannels: { email: true, whatsapp: true } })).toEqual(['email']);
    expect(requestedMarketingChannels({ ...input, email: 'a@x.in', consentChannels: {} })).toEqual([]);
  });

  it('falls back to the single marketingConsent tick for each contact, and nothing when unticked', () => {
    expect(requestedMarketingChannels({ ...input, email: 'a@x.in', phone: '+919876543210', marketingConsent: true })).toEqual(['email', 'whatsapp']);
    expect(requestedMarketingChannels({ ...input, email: 'a@x.in' })).toEqual([]);
  });
});

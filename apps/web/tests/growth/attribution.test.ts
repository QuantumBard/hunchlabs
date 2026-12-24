import { attributionSchema } from '@hunchlabs/contracts';
import { NextRequest, NextResponse } from 'next/server';
import { describe, expect, it } from 'vitest';

import {
  ANONYMOUS_ID_COOKIE,
  ATTRIBUTION_COOKIE,
  ATTRIBUTION_COOKIE_MAX_AGE_SEC,
  ATTRIBUTION_COOKIE_MAX_BYTES,
  applyAttribution,
  computeAttributionUpdate,
  encodedCookieLength,
  parseAttributionCookie,
  readAttributionCookies,
  sanitizeToken,
  serializeAttribution,
  toContractAttribution,
  touchFromRequest,
} from '@/lib/attribution';

const NOW = new Date('2026-12-24T10:00:00.000Z');
const ID = '0b6f6f3e-6f2b-4c55-9a0e-3f1f6a1d2c3b';
const touch = (path: string, referrer?: string | null, firstVisit = true) =>
  touchFromRequest({ url: new URL(path, 'https://hunchlabs.in'), referrer: referrer ?? null, now: NOW }, firstVisit);

describe('attribution allow-list (Plan 03 G2)', () => {
  it('keeps URL-safe tokens and drops anything that could be PII', () => {
    expect(sanitizeToken('diwali_2026')).toBe('diwali_2026');
    expect(sanitizeToken('  summer sale ')).toBe('summer_sale');
    expect(sanitizeToken('priya@gmail.com')).toBeUndefined();
    expect(sanitizeToken('+91 98765 43210')).toBeUndefined();
    expect(sanitizeToken('9876543210')).toBeUndefined();
    expect(sanitizeToken('x'.repeat(65))).toBeUndefined();
    expect(sanitizeToken('<script>')).toBeUndefined();
  });

  it('reads only the allow-listed query keys', () => {
    const value = touch('/?utm_source=ig&utm_medium=social&email=priya%40gmail.com&name=Priya&phone=9876543210&gclid=abc&fbclid=def');
    expect(value).toEqual({ s: 'ig', m: 'social', t: 'unknown', p: '/', at: '2026-12-24T10:00:00Z' });
    expect(JSON.stringify(value)).not.toMatch(/priya|9876543210|gclid|fbclid/i);
  });

  it('classifies share links, ads, partners, search and direct visits', () => {
    expect(touch('/b/Ab3dE6gH?ch=wa&ref=K7Q2M9XR')).toMatchObject({ t: 'buyer_share', ch: 'whatsapp', sc: 'Ab3dE6gH', r: 'K7Q2M9XR', p: '/b/Ab3dE6gH' });
    expect(touch('/b/Ab3dE6gH?ch=ig')).toMatchObject({ t: 'seller_share', ch: 'instagram', sc: 'Ab3dE6gH' });
    expect(touch('/?utm_source=meta&utm_medium=paid_social')).toMatchObject({ t: 'ad' });
    expect(touch('/?utm_source=kofluence&utm_medium=creator')).toMatchObject({ t: 'partner' });
    expect(touch('/pricing', 'https://www.google.com/')).toMatchObject({ t: 'search', p: '/pricing' });
    expect(touch('/')).toMatchObject({ t: 'direct' });
    expect(touch('/pricing', 'https://hunchlabs.in/')).toBeNull();
    expect(touch('/pricing', null, false)).toBeNull();
  });

  it('writes the first touch once and replaces only the last touch', () => {
    const first = computeAttributionUpdate({ url: new URL('https://hunchlabs.in/?utm_source=ig&utm_campaign=launch'), now: NOW }, {}, () => ID);
    expect(first).toMatchObject({ anonymousId: ID, writeAnonymousId: true, writeAttribution: true });
    expect(first.attribution.f).toMatchObject({ s: 'ig', c: 'launch' });
    expect(first.attribution.l).toBeUndefined();

    const second = computeAttributionUpdate(
      { url: new URL('https://hunchlabs.in/b/Ab3dE6gH?ch=wa&ref=K7Q2M9XR'), now: NOW },
      { anonymousId: ID, cookie: first.cookieValue },
      () => 'unused',
    );
    expect(second.anonymousId).toBe(ID);
    expect(second.attribution.f).toMatchObject({ s: 'ig', c: 'launch' });
    expect(second.attribution.l).toMatchObject({ t: 'buyer_share', r: 'K7Q2M9XR' });

    const third = computeAttributionUpdate(
      { url: new URL('https://hunchlabs.in/b/Zz9yX8wV?ch=qr'), now: NOW },
      { anonymousId: ID, cookie: second.cookieValue },
    );
    expect(third.attribution.f).toEqual(second.attribution.f);
    expect(third.attribution.l).toMatchObject({ t: 'seller_share', ch: 'qr', sc: 'Zz9yX8wV' });
  });

  it('does not rewrite cookies when a visit carries no attribution signal', () => {
    const first = computeAttributionUpdate({ url: new URL('https://hunchlabs.in/?utm_source=ig'), now: NOW }, {}, () => ID);
    const revisit = computeAttributionUpdate({ url: new URL('https://hunchlabs.in/pricing'), referrer: 'https://hunchlabs.in/', now: NOW }, { anonymousId: ID, cookie: first.cookieValue });
    expect(revisit).toMatchObject({ writeAnonymousId: false, writeAttribution: false, anonymousId: ID });
  });

  it('never exceeds 1 KB, even with every field at its maximum length', () => {
    const long = 'a'.repeat(64);
    const fullTouch = { s: long, m: long, c: long, t: 'unknown' as const, ch: 'whatsapp' as const, sc: long, r: long, p: `/${'p'.repeat(99)}`, at: '2026-12-24T10:00:00Z' };
    const json = serializeAttribution({ v: 1, f: { ...fullTouch }, l: { ...fullTouch } });
    expect(encodedCookieLength(json)).toBeLessThanOrEqual(ATTRIBUTION_COOKIE_MAX_BYTES);
    const parsed = parseAttributionCookie(json);
    expect(parsed?.l).toMatchObject({ s: long, r: long });
    expect(attributionSchema.safeParse(toContractAttribution(parsed)).success).toBe(true);
  });

  it('re-validates cookie contents instead of trusting them', () => {
    const tampered = JSON.stringify({ v: 1, f: { s: 'priya@gmail.com', t: 'hacker', ch: 'telegram', m: 'ok', extra: 'x' } });
    expect(parseAttributionCookie(tampered)).toEqual({ v: 1, f: { m: 'ok' } });
    expect(parseAttributionCookie('not json')).toBeNull();
    expect(parseAttributionCookie(JSON.stringify({ v: 2 }))).toBeNull();
  });

  it('maps cookies to the API contract (anonymous id, attribution, referral code)', () => {
    const update = computeAttributionUpdate({ url: new URL('https://hunchlabs.in/b/Ab3dE6gH?ch=wa&ref=K7Q2M9XR'), now: NOW }, {}, () => ID);
    const values = readAttributionCookies({
      get: (name) => (name === ANONYMOUS_ID_COOKIE ? { value: ID } : name === ATTRIBUTION_COOKIE ? { value: encodeURIComponent(update.cookieValue) } : undefined),
    });
    expect(values.anonymousId).toBe(ID);
    expect(values.referralCode).toBe('K7Q2M9XR');
    expect(attributionSchema.parse(values.attribution)).toMatchObject({ firstTouch: { refType: 'buyer_share', channel: 'whatsapp', shareCode: 'Ab3dE6gH' } });
  });
});

describe('applyAttribution (non-cached responses)', () => {
  it('sets first-party, lax, 90-day cookies without HttpOnly; Secure on https', () => {
    const request = new NextRequest('https://hunchlabs.in/b/Ab3dE6gH?ch=wa&ref=K7Q2M9XR');
    const response = applyAttribution(request, NextResponse.next());
    const setCookie = response.headers.getSetCookie();
    expect(setCookie).toHaveLength(2);
    for (const cookie of setCookie) {
      expect(cookie).toMatch(/Path=\//);
      expect(cookie).toMatch(/SameSite=lax/i);
      expect(cookie).toMatch(new RegExp(`Max-Age=${ATTRIBUTION_COOKIE_MAX_AGE_SEC}`));
      expect(cookie).toMatch(/Secure/);
      expect(cookie).not.toMatch(/HttpOnly/i);
    }
    const attr = response.cookies.get(ATTRIBUTION_COOKIE)?.value ?? '';
    expect(encodedCookieLength(attr)).toBeLessThanOrEqual(ATTRIBUTION_COOKIE_MAX_BYTES);
  });

  it('leaves the response untouched when nothing changed', () => {
    const first = applyAttribution(new NextRequest('https://hunchlabs.in/?utm_source=ig'), NextResponse.next());
    const request = new NextRequest('https://hunchlabs.in/pricing', { headers: { referer: 'https://hunchlabs.in/' } });
    request.cookies.set(ANONYMOUS_ID_COOKIE, first.cookies.get(ANONYMOUS_ID_COOKIE)!.value);
    request.cookies.set(ATTRIBUTION_COOKIE, first.cookies.get(ATTRIBUTION_COOKIE)!.value);
    const response = applyAttribution(request, NextResponse.next());
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it('omits Secure on plain-http local development', () => {
    const previous = process.env.NODE_ENV;
    try {
      (process.env as Record<string, string>).NODE_ENV = 'development';
      const response = applyAttribution(new NextRequest('http://localhost:3000/?utm_source=ig'), NextResponse.next());
      expect(response.headers.getSetCookie().every((cookie) => !/Secure/.test(cookie))).toBe(true);
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = previous;
    }
  });
});

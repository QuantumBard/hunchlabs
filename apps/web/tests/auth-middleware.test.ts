import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { config as middlewareConfig } from '@/middleware';
import {
  isProtectedPath,
  isPublicCacheablePath,
  NO_STORE,
  PUBLIC_CACHEABLE_FILES,
  PUBLIC_CACHEABLE_PAGES,
  PUBLIC_CACHEABLE_PREFIXES,
  updateSession,
} from '@/utils/supabase/middleware';

/** The matcher source as a plain regular expression (Next compiles it the same way for these paths). */
const matcher = new RegExp(`^${middlewareConfig.matcher[0]}$`);

const PUBLIC_PATHS = [
  '/',
  ...PUBLIC_CACHEABLE_PAGES,
  ...PUBLIC_CACHEABLE_PAGES.map((page) => `${page}/nested`),
  ...PUBLIC_CACHEABLE_PREFIXES.map((prefix) => `${prefix}/kora`),
  ...PUBLIC_CACHEABLE_PREFIXES,
  ...PUBLIC_CACHEABLE_FILES,
  '/b/kora/first-batch',
  '/brands/kora-foods',
  '/s/Ab3dE9',
  '/og/batch/123',
];

const DYNAMIC_PATHS = [
  '/workspace',
  '/workspace/kora/team',
  '/account',
  '/account/security/mfa',
  '/orders/123',
  '/onboarding',
  '/onboarding/consent',
  '/checkout/abc',
  '/auth/signin',
  '/auth/continue',
  '/auth/callback',
  '/pricing-x',
  '/faqs',
  '/bx',
  '/sx',
  '/settings',
  '/api/healthz',
];

const ASSET_PATHS = ['/_next/static/chunks/main.js', '/_next/image', '/favicon.ico', '/images/hero.webp', '/logo.svg', '/api/health', '/api/health/ready'];

function request(path: string, init: { cookie?: string } = {}): NextRequest {
  return new NextRequest(new URL(path, 'http://localhost:3110'), {
    headers: init.cookie ? { cookie: init.cookie } : {},
  });
}

function setCookieNames(response: Response): string[] {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split('=')[0] ?? '')
    .sort();
}

describe('route classification', () => {
  it('protects signed-in areas only', () => {
    for (const path of ['/workspace', '/workspace/kora', '/account', '/account/privacy', '/orders', '/orders/1', '/onboarding', '/onboarding/consent']) {
      expect(isProtectedPath(path), path).toBe(true);
    }
    for (const path of ['/', '/checkout', '/checkout/abc', '/workspaces', '/accounting', '/orders-old', '/auth/signin', '/b/kora']) {
      expect(isProtectedPath(path), path).toBe(false);
    }
  });

  it('treats marketing, share and brand pages as public and cacheable', () => {
    for (const path of PUBLIC_PATHS) expect(isPublicCacheablePath(path), path).toBe(true);
    for (const path of DYNAMIC_PATHS) expect(isPublicCacheablePath(path), path).toBe(false);
  });
});

describe('middleware matcher', () => {
  it('skips every public cacheable path (no Set-Cookie on CDN-cached pages)', () => {
    for (const path of PUBLIC_PATHS) expect(matcher.test(path), path).toBe(false);
  });

  it('skips static assets and the health check', () => {
    for (const path of ASSET_PATHS) expect(matcher.test(path), path).toBe(false);
  });

  it('runs on protected, auth, checkout and look-alike paths', () => {
    for (const path of DYNAMIC_PATHS) expect(matcher.test(path), path).toBe(true);
  });
});

describe('updateSession without Supabase configured', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  function unconfigured(nodeEnv: string) {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', '');
    vi.stubEnv('NODE_ENV', nodeEnv);
  }

  it('fails closed on protected routes in production', async () => {
    unconfigured('production');
    const response = await updateSession(request('/account/security?tab=mfa'));
    expect(response.status).toBe(307);
    const location = new URL(response.headers.get('location') ?? '');
    expect(location.pathname).toBe('/auth/signin');
    expect(location.searchParams.get('redirect')).toBe('/account/security?tab=mfa');
    expect(location.searchParams.get('error')).toBe('auth_unavailable');
    expect(response.headers.get('cache-control')).toBe(NO_STORE);
  });

  it('lets protected routes through in development, marked no-store', async () => {
    unconfigured('development');
    const response = await updateSession(request('/workspace/kora'));
    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(response.headers.get('cache-control')).toBe(NO_STORE);
  });

  it('applies attribution cookies on matched routes', async () => {
    unconfigured('development');
    const response = await updateSession(request('/checkout/abc?utm_source=instagram&utm_campaign=launch'));
    expect(setCookieNames(response)).toEqual(['hl_aid', 'hl_attr']);
    expect(response.headers.get('cache-control')).toBe(NO_STORE);
  });

  it('never sets cookies on public cacheable routes, even with UTM parameters', async () => {
    unconfigured('development');
    for (const path of ['/pricing?utm_source=instagram', '/b/kora?utm_source=wa', '/?ref=abc']) {
      const response = await updateSession(request(path));
      expect(response.headers.getSetCookie(), path).toEqual([]);
      expect(response.headers.get('cache-control'), path).toBeNull();
    }
  });
});

describe('updateSession with Supabase configured', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('redirects signed-out visitors of protected routes to sign-in with the return path', async () => {
    // No auth cookies: the SDK has no session to refresh, so nothing is sent over the network.
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:9');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
    const response = await updateSession(request('/orders/123'));
    expect(response.status).toBe(307);
    const location = new URL(response.headers.get('location') ?? '');
    expect(location.pathname).toBe('/auth/signin');
    expect(location.searchParams.get('redirect')).toBe('/orders/123');
    expect(response.headers.get('cache-control')).toBe(NO_STORE);
  });

  it('lets signed-out visitors use checkout and the auth pages', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:9');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
    for (const path of ['/checkout/abc', '/auth/signin', '/auth/invite?token=x']) {
      const response = await updateSession(request(path));
      expect(response.headers.get('x-middleware-next'), path).toBe('1');
    }
  });
});

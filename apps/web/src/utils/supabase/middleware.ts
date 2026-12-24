import { createServerClient } from '@supabase/ssr';
import { type NextRequest, NextResponse } from 'next/server';
import { applyAttribution } from '@/lib/attribution';
import { supabasePublicConfig } from '@/lib/session/config';
import { parseIntent, safeRedirectPath } from '@/lib/session/post-auth-router';

/**
 * Session refresh and route protection (Plan 01 §6.1, §10.3).
 *
 * - Public cacheable routes never touch Supabase or set cookies. The `src/middleware.ts` matcher
 *   skips them; {@link isPublicCacheablePath} repeats the list as defense in depth.
 * - Everything else refreshes the Supabase session with `getClaims()` (verifies the JWT and
 *   rotates the refresh token when needed) and passes through growth's `applyAttribution`.
 * - Protected routes without valid claims redirect to `/auth/signin?redirect=<path+search>`.
 * - Protected responses, and any response that sets a cookie, are `Cache-Control: private, no-store`.
 *
 * Middleware is not the security boundary: the API authorises every request itself.
 */

/** Signed-in only. `/checkout/*` is not here: checkout signs buyers in inline (PhoneOtpInline). */
export const PROTECTED_PREFIXES = ['/workspace', '/account', '/orders', '/onboarding'] as const;

/** Marketing pages: exact path or anything below it. */
export const PUBLIC_CACHEABLE_PAGES = [
  '/how-it-works',
  '/pricing',
  '/use-cases',
  '/examples',
  '/faq',
  '/legal',
  '/methodology',
  '/for-buyers',
  '/waitlist',
] as const;

/** Share links, brand pages, short links and OG images. */
export const PUBLIC_CACHEABLE_PREFIXES = ['/b', '/brands', '/s', '/og'] as const;

export const PUBLIC_CACHEABLE_FILES = ['/sitemap.xml', '/robots.txt'] as const;

export const NO_STORE = 'private, no-store';

function underPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some((prefix) => underPrefix(pathname, prefix));
}

export function isPublicCacheablePath(pathname: string): boolean {
  if (pathname === '/' || pathname === '') return true;
  if ((PUBLIC_CACHEABLE_FILES as readonly string[]).includes(pathname)) return true;
  return (
    PUBLIC_CACHEABLE_PAGES.some((page) => underPrefix(pathname, page)) ||
    PUBLIC_CACHEABLE_PREFIXES.some((prefix) => underPrefix(pathname, prefix))
  );
}

/** `/auth/signin?redirect=<path+search>` (plus `error`), on the request's origin. */
export function signInRedirectUrl(request: NextRequest, error?: string): URL {
  const url = request.nextUrl.clone();
  const target = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  url.pathname = '/auth/signin';
  url.search = '';
  if (safeRedirectPath(target)) url.searchParams.set('redirect', target);
  if (error) url.searchParams.set('error', error);
  return url;
}

/** Signed-in visitors of the sign-in/up pages go through the post-auth router instead. */
function continueRedirectUrl(request: NextRequest): URL {
  const url = request.nextUrl.clone();
  const redirect = safeRedirectPath(request.nextUrl.searchParams.get('redirect'));
  const intent = parseIntent(request.nextUrl.searchParams.get('intent'));
  url.pathname = '/auth/continue';
  url.search = '';
  if (redirect) url.searchParams.set('redirect', redirect);
  if (intent) url.searchParams.set('intent', intent.toLowerCase());
  return url;
}

function isAuthEntryPath(pathname: string): boolean {
  return pathname === '/auth/signin' || pathname === '/auth/signup';
}

function finalize(request: NextRequest, response: NextResponse, noStore: boolean): NextResponse {
  const result = applyAttribution(request, response);
  if (noStore || result.cookies.getAll().length > 0) result.headers.set('Cache-Control', NO_STORE);
  return result;
}

function redirectWithCookies(target: URL, from: NextResponse): NextResponse {
  const redirect = NextResponse.redirect(target);
  for (const cookie of from.cookies.getAll()) redirect.cookies.set(cookie);
  return redirect;
}

export async function updateSession(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;

  // Defense in depth: never set cookies on cacheable public routes, not even attribution.
  if (isPublicCacheablePath(pathname)) return NextResponse.next();

  const isProtected = isProtectedPath(pathname);
  const config = supabasePublicConfig();
  if (!config) {
    if (isProtected && process.env.NODE_ENV === 'production') {
      return finalize(request, NextResponse.redirect(signInRedirectUrl(request, 'auth_unavailable')), true);
    }
    return finalize(request, NextResponse.next({ request }), isProtected);
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(config.url, config.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  // Do not run code between createServerClient and getClaims(): it refreshes the session.
  let signedIn = false;
  try {
    const { data, error } = await supabase.auth.getClaims();
    signedIn = !error && Boolean(data?.claims?.sub);
  } catch {
    signedIn = false;
  }

  if (isProtected && !signedIn) {
    return finalize(request, redirectWithCookies(signInRedirectUrl(request), response), true);
  }
  if (signedIn && isAuthEntryPath(pathname) && !request.nextUrl.searchParams.has('error')) {
    return finalize(request, redirectWithCookies(continueRedirectUrl(request), response), true);
  }

  return finalize(request, response, isProtected);
}

/** @deprecated Use {@link updateSession}. */
export const createClient = updateSession;

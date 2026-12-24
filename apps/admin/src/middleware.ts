import { createServerClient } from '@supabase/ssr';
import { type NextRequest, NextResponse } from 'next/server';

import { PATH_HEADER } from './lib/auth/path-header';
import { ACTIVITY_COOKIE, evaluateActivity, isPrefetchRequest, parseEpochSeconds } from './lib/auth/session-policy';
import { safeNextPath, sessionStartSec } from './lib/auth/staff-gate';
import { adminCookieOptions } from './lib/supabase/cookies';

/** Reachable without a session (sign-in flow and the generic error pages). */
const PUBLIC_PATHS = ['/sign-in', '/auth/callback', '/auth/sign-out', '/forbidden', '/unavailable'];

function isPublic(pathname: string): boolean {
  return PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Refreshes the Supabase session cookie, sends signed-out visitors to `/sign-in`, and enforces
 * the staff session limits (Plan 01 §7.3: 12 h absolute, 60 min idle) before any page renders.
 * Pages still run the full gate (`requireStaff`): this is the first fence, not the only one.
 */
export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(PATH_HEADER, safeNextPath(`${pathname}${search}`));
  let response = NextResponse.next({ request: { headers: requestHeaders } });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return noStore(response);

  const secure = request.nextUrl.protocol === 'https:';
  const supabase = createServerClient(url, key, {
    cookieOptions: adminCookieOptions(secure),
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list, cacheHeaders) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request: { headers: requestHeaders } });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
        for (const [header, value] of Object.entries(cacheHeaders ?? {})) response.headers.set(header, value);
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;

  if (!claims) {
    if (isPublic(pathname)) return noStore(response);
    if (pathname === '/auth/activity') return noStore(NextResponse.json({ error: 'signed-out' }, { status: 401 }));
    return redirectWith(response, request, `/sign-in?next=${encodeURIComponent(safeNextPath(`${pathname}${search}`))}`);
  }
  if (isPublic(pathname)) return noStore(response);

  const nowSec = Math.floor(Date.now() / 1000);
  const amr = Array.isArray(claims.amr)
    ? claims.amr.flatMap((entry) => (typeof entry === 'object' && entry ? [{ method: entry.method, timestamp: entry.timestamp }] : []))
    : [];
  const idleSec = positiveInt(process.env.STAFF_SESSION_IDLE_SEC, 3_600);
  const verdict = evaluateActivity({
    nowSec,
    lastSeenSec: parseEpochSeconds(request.cookies.get(ACTIVITY_COOKIE)?.value),
    sessionStartSec: sessionStartSec(amr),
    idleSec,
    maxAgeSec: positiveInt(process.env.STAFF_SESSION_MAX_AGE_SEC, 43_200),
  });
  if (verdict !== 'active') {
    const reason = verdict === 'idle' ? 'idle' : 'expired';
    if (pathname === '/auth/activity') return noStore(NextResponse.json({ error: reason }, { status: 401 }));
    return redirectWith(response, request, `/auth/sign-out?reason=${reason}`);
  }

  if (!isPrefetchRequest(request.headers)) {
    response.cookies.set(ACTIVITY_COOKIE, String(nowSec), { httpOnly: true, sameSite: 'strict', secure, path: '/', maxAge: idleSec });
  }
  return noStore(response);
}

function noStore(response: NextResponse): NextResponse {
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

/** Redirect that keeps any refreshed auth cookies. */
function redirectWith(source: NextResponse, request: NextRequest, location: string): NextResponse {
  const redirect = NextResponse.redirect(new URL(location, request.url));
  for (const cookie of source.cookies.getAll()) redirect.cookies.set(cookie);
  return noStore(redirect);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|images/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};

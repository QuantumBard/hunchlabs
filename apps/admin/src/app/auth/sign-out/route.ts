import { type NextRequest, NextResponse } from 'next/server';

import { clearActivity } from '@/lib/auth/activity-cookie';
import { ADMIN_AUTH_COOKIE } from '@/lib/auth/session-policy';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const FORBIDDEN = new Set(['domain', 'sign-in-method', 'no-role']);
const SIGN_IN = new Set(['idle', 'expired', 'signed-out']);

async function signOut(request: NextRequest, reason: string | null) {
  try {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut({ scope: 'local' });
  } catch {
    // Already invalid or Supabase unreachable: the cookies are cleared below either way.
  }
  await clearActivity();
  const target = reason && FORBIDDEN.has(reason) ? `/forbidden?reason=${reason}` : `/sign-in?reason=${reason && SIGN_IN.has(reason) ? reason : 'signed-out'}`;
  const response = NextResponse.redirect(new URL(target, request.url), { status: 303 });
  for (const cookie of request.cookies.getAll()) {
    if (cookie.name.startsWith(ADMIN_AUTH_COOKIE)) response.cookies.delete(cookie.name);
  }
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

/** Gate redirects (idle, expired, forbidden) arrive as GET. */
export function GET(request: NextRequest) {
  return signOut(request, request.nextUrl.searchParams.get('reason'));
}

/** The sign-out button posts here. */
export function POST(request: NextRequest) {
  return signOut(request, 'signed-out');
}

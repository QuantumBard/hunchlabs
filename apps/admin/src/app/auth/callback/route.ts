import { type NextRequest, NextResponse } from 'next/server';

import { clearActivity, touchActivity } from '@/lib/auth/activity-cookie';
import { isStaffEmail, safeNextPath, signInMethodAllowed } from '@/lib/auth/staff-gate';
import { allowedStaffSignInMethods, serverEnv } from '@/lib/env';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * Google OAuth return (PKCE). Server-side check (Plan 01 §7.3): the verified e-mail must be on
 * STAFF_EMAIL_DOMAINS and the session must come from an allowed method; anyone else is signed
 * out at once and sees the generic 403 page. Roles and aal2 are checked by the page gate.
 */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code');
  const next = safeNextPath(request.nextUrl.searchParams.get('next'));
  const to = (path: string) => NextResponse.redirect(new URL(path, request.url));
  if (!code) return to('/sign-in?error=callback');

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return to('/sign-in?error=callback');

  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const amr = Array.isArray(claims?.amr)
    ? (claims.amr as unknown[]).flatMap((entry) =>
        entry && typeof entry === 'object' ? [{ method: String((entry as { method?: unknown }).method), timestamp: Number((entry as { timestamp?: unknown }).timestamp) }] : [],
      )
    : [];
  const staffDomain = isStaffEmail(typeof claims?.email === 'string' ? claims.email : null, serverEnv().staffDomains);
  if (!claims || !staffDomain || !signInMethodAllowed(amr, allowedStaffSignInMethods())) {
    await supabase.auth.signOut({ scope: 'local' });
    await clearActivity();
    return to(`/forbidden?reason=${!claims || !staffDomain ? 'domain' : 'sign-in-method'}`);
  }
  await touchActivity();
  return to(next);
}

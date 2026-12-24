import type { CookieOptionsWithName } from '@supabase/ssr';

import { ADMIN_AUTH_COOKIE } from '../auth/session-policy';

/**
 * Host-only admin auth cookies (Plan 01 §7.3: no session sharing with the web app). A distinct
 * name keeps them apart from apps/web on localhost, where ports share cookies. SameSite=Lax is
 * needed for the PKCE verifier on the OAuth redirect back to `/auth/callback`.
 */
export function adminCookieOptions(secure: boolean): CookieOptionsWithName {
  return { name: ADMIN_AUTH_COOKIE, path: '/', sameSite: 'lax', secure };
}

import type { NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { sanitiseErrorCode } from '@/lib/session/auth-errors';
import { continueHref, parseIntent, safeRedirectPath, signInHref } from '@/lib/session/post-auth-router';
import { seeOther } from '@/lib/session/route-helpers';
import { getServerSupabase } from '@/lib/session/server';

export const dynamic = 'force-dynamic';

const EMAIL_LINK_TYPES = new Set(['email', 'magiclink', 'signup', 'invite', 'recovery', 'email_change']);

/** `path` plus `error=<code>`, keeping its existing query. */
function withError(path: string, code: string): string {
  const url = new URL(path, 'http://local.invalid');
  url.searchParams.set('error', code);
  return `${url.pathname}${url.search}`;
}

/**
 * OAuth / email-link return (Plan 01 §4.1, §4.3). Exchanges the PKCE `code` (or verifies an email
 * `token_hash`) with the server client so the session lands in cookies, then hands over to the
 * post-auth router with `next` as its `redirect`. Linking flows (`next` under `/account`) return
 * there with `?error=` on failure; sign-in failures go to `/auth/signin?error=oauth`.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeRedirectPath(params.get('next'));
  const intent = parseIntent(params.get('intent'));
  const isLinking = Boolean(next && (next === '/account' || next.startsWith('/account/') || next.startsWith('/account?')));

  const fail = (code: string | null) => {
    if (isLinking && next) {
      return seeOther(withError(next, sanitiseErrorCode(code) ?? 'link_failed'));
    }
    return seeOther(signInHref({ redirect: next, intent, error: 'oauth' }));
  };

  const providerError = params.get('error_code') ?? params.get('error');
  if (providerError) return fail(providerError);

  const supabase = await getServerSupabase();
  if (!supabase) return seeOther(signInHref({ redirect: next, intent, error: 'auth_unavailable' }));

  const code = params.get('code');
  const tokenHash = params.get('token_hash');
  const type = params.get('type');
  try {
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) return fail(error.code ?? null);
    } else if (tokenHash && type && EMAIL_LINK_TYPES.has(type)) {
      const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: type as EmailOtpType });
      if (error) return fail(error.code ?? null);
    } else {
      return fail(null);
    }
  } catch {
    return fail(null);
  }

  return seeOther(continueHref({ redirect: next, intent }));
}

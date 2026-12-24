import type { NextRequest } from 'next/server';
import { safeRedirectPath } from '@/lib/session/post-auth-router';
import { isSameOriginRequest, seeOther } from '@/lib/session/route-helpers';
import { getServerSupabase } from '@/lib/session/server';

export const dynamic = 'force-dynamic';

type Scope = 'local' | 'others' | 'global';

function parseScope(value: FormDataEntryValue | null | undefined): Scope {
  return value === 'global' || value === 'others' ? value : 'local';
}

/** Sign-out may land on a safe path, or on the sign-in page itself (e.g. "Switch account"). */
function destination(value: FormDataEntryValue | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  if (value === '/auth/signin' || value.startsWith('/auth/signin?')) {
    const query = value.slice('/auth/signin'.length);
    return safeRedirectPath(`/x${query}`) ? value : null;
  }
  return safeRedirectPath(value);
}

/**
 * `POST /auth/signout` (form field `scope`: `local` | `others` | `global`; optional `next`).
 * Same-origin only. Server-side sign-out clears the session cookies on this response.
 */
export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request.headers)) {
    return new Response('Forbidden', { status: 403 });
  }

  const form = await request.formData().catch(() => null);
  const scope = parseScope(form?.get('scope'));
  const next = destination(form?.get('next'));

  const supabase = await getServerSupabase();
  if (supabase) {
    try {
      await supabase.auth.signOut({ scope });
    } catch {
      // Local cookies are cleared by the client either way; nothing else to do.
    }
  }

  return seeOther(next ?? (scope === 'others' ? '/account/security' : '/'));
}

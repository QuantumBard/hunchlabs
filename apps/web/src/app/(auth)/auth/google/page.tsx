'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { Card } from '@hunchlabs/ui';
import { AuthCardFallback } from '@/components/auth/auth-card-fallback';
import { parseContact } from '@/lib/auth-flow';
import { describeAuthError } from '@/lib/session/auth-errors';
import { parseIntent, safeRedirectPath, withQuery } from '@/lib/session/post-auth-router';
import { useSession } from '@/lib/session/use-session';
import { getBrowserSupabase } from '@/utils/supabase/client';

/** Starts Google sign-in (PKCE). Returns to `/auth/callback?next=…&intent=…`. */
function GoogleStart() {
  const searchParams = useSearchParams();
  const { configured } = useSession();
  const redirect = safeRedirectPath(searchParams.get('redirect'));
  const intent = parseIntent(searchParams.get('intent'));
  const hint = parseContact(searchParams.get('login_hint') ?? '');
  const loginHint = hint?.channel === 'email' ? hint.value : null;
  const startedRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (startedRef.current) return;
    const supabase = getBrowserSupabase();
    if (!supabase) return;
    startedRef.current = true;
    const redirectTo = `${window.location.origin}${withQuery('/auth/callback', {
      next: redirect,
      intent: intent?.toLowerCase(),
    })}`;
    supabase.auth
      .signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          queryParams: { prompt: 'select_account', ...(loginHint ? { login_hint: loginHint } : {}) },
        },
      })
      .then(({ error: oauthError }) => {
        if (oauthError) setError(describeAuthError(oauthError).message);
      })
      .catch((oauthError: unknown) => setError(describeAuthError(oauthError).message));
  }, [redirect, intent, loginHint]);

  const back = withQuery('/auth/signin', { redirect, intent: intent?.toLowerCase() });
  const message = !configured ? describeAuthError('auth_not_configured').message : error;

  return (
    <Card variant="elevated" redEdge className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md">
      {message ? (
        <>
          <h1 className="font-headline text-headline-md text-cloud">Google sign-in unavailable</h1>
          <p role="alert" className="font-body text-body-md text-muted">
            {message}
          </p>
          <Link href={back} className="self-start font-label text-label-sm text-accent-red hover:text-cloud">
            Use your mobile number or email instead
          </Link>
        </>
      ) : (
        <>
          <div className="flex items-center gap-gutter-sm text-cloud">
            <Loader2 className="w-5 h-5 text-accent-red animate-spin shrink-0" aria-hidden="true" />
            <h1 className="font-headline text-headline-md">Redirecting to Google</h1>
          </div>
          <p className="font-body text-body-md text-muted">Choose the Google account to use with HunchLabs.</p>
          <Link href={back} className="self-start font-label text-label-sm text-accent-red hover:text-cloud">
            Cancel
          </Link>
        </>
      )}
    </Card>
  );
}

export default function GoogleStartPage() {
  return (
    <Suspense fallback={<AuthCardFallback label="Connecting to Google…" />}>
      <GoogleStart />
    </Suspense>
  );
}

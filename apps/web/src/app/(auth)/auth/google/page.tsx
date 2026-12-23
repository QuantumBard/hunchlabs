'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { Card } from '@hunchlabs/ui';
import { createClient } from '@/utils/supabase/client';

function GoogleRedirectContent() {
  const searchParams = useSearchParams();
  const startedRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const flow = searchParams.get('flow') === 'signup' ? 'signup' : 'signin';

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    let active = true;

    async function startGoogleSignIn() {
      try {
        const supabase = createClient();
        const redirectTo = new URL('/auth/google/callback', window.location.origin);
        redirectTo.searchParams.set('flow', flow);
        const { error: authError } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: redirectTo.toString(),
            queryParams: { prompt: 'select_account' },
          },
        });

        if (authError) throw authError;
      } catch (authError) {
        if (active) {
          setError(
            authError instanceof Error
              ? authError.message
              : 'Google sign-in could not be started. Check the Supabase Google provider setup.',
          );
        }
      }
    }

    void startGoogleSignIn();
    return () => {
      active = false;
    };
  }, [flow]);

  return (
    <Card
      variant="elevated"
      redEdge
      className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md"
    >
      {error ? (
        <>
          <h1 className="font-headline text-headline-md text-cloud">Google sign-in unavailable</h1>
          <p role="alert" className="font-body text-body-md text-muted">
            {error}
          </p>
          <p className="font-body text-body-sm text-muted">
            Configure the Google provider in Supabase Auth and allow this callback URL before
            retrying.
          </p>
          <Link
            href={flow === 'signup' ? '/auth/signup' : '/auth/signin'}
            className="self-start font-label text-label-sm text-accent-red hover:text-cloud"
          >
            Return to auth
          </Link>
        </>
      ) : (
        <>
          <div className="flex items-center gap-gutter-sm text-cloud">
            <Loader2 className="w-5 h-5 text-accent-red animate-spin shrink-0" aria-hidden="true" />
            <h1 className="font-headline text-headline-md">Redirecting to Google</h1>
          </div>
          <p className="font-body text-body-md text-muted">
            {flow === 'signup'
              ? 'Connecting your Google account to create your HunchLabs profile.'
              : 'Verifying your Google account with HunchLabs.'}
          </p>
          <Link
            href={flow === 'signup' ? '/auth/signup' : '/auth/signin'}
            className="self-start font-label text-label-sm text-accent-red hover:text-cloud"
          >
            Cancel and return
          </Link>
        </>
      )}
    </Card>
  );
}

export default function GoogleRedirectPage() {
  return (
    <Suspense
      fallback={
        <Card variant="elevated" redEdge className="p-gutter-lg md:p-gutter-xl">
          <div className="py-gutter-lg text-center font-body text-body-md text-muted">
            Connecting to Google...
          </div>
        </Card>
      }
    >
      <GoogleRedirectContent />
    </Suspense>
  );
}

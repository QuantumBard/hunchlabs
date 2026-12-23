'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2, ShieldAlert } from 'lucide-react';
import { Card } from '@hunchlabs/ui';
import { useWorkspace } from '@/hooks/use-workspace';
import {
  deriveNameFromContact,
  hasCompletedOnboardingForContact,
  hasSellerAccountForContact,
} from '@/lib/auth-flow';
import { createClient } from '@/utils/supabase/client';

function GoogleCallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { snapshot, hydrated, signInDemo } = useWorkspace();
  const handledRef = useRef(false);
  const [callbackError, setCallbackError] = useState<string | null>(null);

  const flow = searchParams.get('flow') === 'signup' ? 'signup' : 'signin';
  const providerError = searchParams.get('error_description') ?? searchParams.get('error');
  const code = searchParams.get('code');

  useEffect(() => {
    if (!hydrated || handledRef.current) return;
    handledRef.current = true;

    async function completeGoogleSignIn() {
      if (providerError) {
        setCallbackError(providerError);
        return;
      }
      if (!code) {
        setCallbackError('Google did not return an authorization code. Please try again.');
        return;
      }

      try {
        const supabase = createClient();
        // createBrowserClient has detectSessionInUrl enabled by default, so
        // getSession() awaits the automatic PKCE exchange before we fall back
        // to an explicit exchangeCodeForSession() call.
        const {
          data: { session },
        } = await supabase.auth.getSession();

        let user = session?.user ?? null;
        if (!user) {
          const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
          if (exchangeError || !data.user) {
            throw exchangeError ?? new Error('Google sign-in did not return a user.');
          }
          user = data.user;
        }

        const email = user.email ?? user.phone ?? '';
        const metadata = user.user_metadata;
        const displayName =
          (typeof metadata.full_name === 'string' && metadata.full_name) ||
          (typeof metadata.name === 'string' && metadata.name) ||
          deriveNameFromContact(email);

        if (flow === 'signup') {
          signInDemo(displayName, email, {
            accountType: 'BUYER',
            enableBoth: false,
            onboardingCompleted: false,
          });
          router.replace('/onboarding');
          return;
        }

        const isSeller = hasSellerAccountForContact(email, snapshot);
        if (!isSeller) {
          signInDemo(displayName, email, { accountType: 'BUYER', enableBoth: false });
          router.replace('/studies');
          return;
        }

        const onboarded = hasCompletedOnboardingForContact(email, snapshot);
        signInDemo(displayName, email, {
          accountType: 'SELLER',
          enableBoth: true,
          onboardingCompleted: onboarded,
        });
        router.replace(onboarded ? '/workspace' : '/onboarding');
      } catch (error) {
        setCallbackError(
          error instanceof Error ? error.message : 'Google sign-in could not be completed.',
        );
      }
    }

    void completeGoogleSignIn();
  }, [code, flow, hydrated, providerError, router, signInDemo, snapshot]);

  if (callbackError) {
    return (
      <Card
        variant="elevated"
        redEdge
        className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md"
      >
        <span className="w-11 h-11 rounded-full bg-primary-container border border-accent-red/40 text-accent-red flex items-center justify-center">
          <ShieldAlert className="w-5 h-5" aria-hidden="true" />
        </span>
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-md text-cloud">Google sign-in cancelled</h1>
          <p className="font-body text-body-md text-muted">{callbackError}</p>
        </div>
        <Link
          href={flow === 'signup' ? '/auth/signup' : '/auth/signin'}
          className="inline-flex items-center justify-center min-h-11 rounded-full bg-dark-primary text-dark-on-primary px-gutter-lg py-2.5 font-label text-label-lg hover:bg-signal-red transition-colors"
        >
          Back to auth
        </Link>
      </Card>
    );
  }

  return (
    <Card
      variant="elevated"
      redEdge
      className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md"
    >
      <div className="flex items-center gap-gutter-sm text-cloud">
        <Loader2 className="w-5 h-5 text-accent-red animate-spin shrink-0" aria-hidden="true" />
        <h1 className="font-headline text-headline-md">Completing Google sign-in</h1>
      </div>
      <p className="font-body text-body-md text-muted">
        {flow === 'signup'
          ? 'Preparing your account onboarding...'
          : 'Checking your account and redirecting you...'}
      </p>
    </Card>
  );
}

export default function GoogleCallbackPage() {
  return (
    <Suspense
      fallback={
        <Card variant="elevated" redEdge className="p-gutter-lg md:p-gutter-xl">
          <div className="py-gutter-lg text-center font-body text-body-md text-muted">
            Completing Google callback...
          </div>
        </Card>
      }
    >
      <GoogleCallbackContent />
    </Suspense>
  );
}

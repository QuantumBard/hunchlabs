'use client';

import type { FormEvent } from 'react';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@hunchlabs/ui';
import { AuthAlert } from '@/components/auth/auth-nav';
import { ConsentFields } from '@/components/auth/consent-fields';
import { OnboardingShell } from '@/components/auth/onboarding-shell';
import { describeAuthError } from '@/lib/session/auth-errors';
import { bootstrapAccount, needsBootstrap, type MarketingChoice } from '@/lib/session/bootstrap';
import { continueHref, parseIntent, safeRedirectPath, signInHref } from '@/lib/session/post-auth-router';
import { primeMe, useMe } from '@/lib/session/use-me';
import { getAccessToken, signOut, useSession } from '@/lib/session/use-session';

function hasMarketing(choice: MarketingChoice): boolean {
  return Boolean(choice.email || choice.whatsapp || choice.sms);
}

/**
 * Consent step of the post-auth router (Plan 01 §5.1, §8.2): new accounts (Google sign-ups,
 * sign-ins that created an account) and accounts whose Terms/Privacy version changed.
 */
function ConsentContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirect = safeRedirectPath(searchParams.get('redirect'));
  const intent = parseIntent(searchParams.get('intent'));
  const session = useSession();
  const { me, status, error: meError, refresh } = useMe();
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [marketing, setMarketing] = useState<MarketingChoice>({});
  const [consentError, setConsentError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [declining, setDeclining] = useState(false);

  const alreadyDone = Boolean(me && !needsBootstrap(me));

  useEffect(() => {
    if (alreadyDone) router.replace(continueHref({ redirect, intent }));
  }, [alreadyDone, router, redirect, intent]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!ageConfirmed) {
      setConsentError('Tick this box to confirm you’re 18 or older and agree to the Terms and Privacy Notice.');
      return;
    }
    if (!me) return;
    setSaving(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        router.replace(signInHref({ redirect, intent }));
        return;
      }
      const fresh = await bootstrapAccount(
        token,
        me,
        { ageConfirmed: true, ...(hasMarketing(marketing) ? { marketing } : {}) },
        { surface: 'onboarding_consent', primaryIntent: intent },
      );
      primeMe(fresh);
      router.replace(continueHref({ redirect, intent }));
    } catch (submitError) {
      setError(describeAuthError(submitError).message);
      setSaving(false);
    }
  }

  async function decline() {
    setDeclining(true);
    await signOut('local').catch(() => undefined);
    router.replace('/');
  }

  const updatedTerms = Boolean(me?.provisioned && me.needsConsent);

  let body;
  if (session.status === 'unauthenticated') {
    body = (
      <>
        <h1 className="font-headline text-headline-md text-cloud">Sign in to continue</h1>
        <Link href={signInHref({ redirect, intent })} className="self-start font-label text-label-sm text-accent-red hover:text-cloud">
          Sign in
        </Link>
      </>
    );
  } else if (status === 'error' && !me) {
    body = (
      <>
        <h1 className="font-headline text-headline-md text-cloud">We couldn’t load your account</h1>
        <AuthAlert message={meError ? describeAuthError(meError).message : null} />
        <Button className="self-start" onClick={() => void refresh()}>
          Try again
        </Button>
      </>
    );
  } else if (!me || alreadyDone) {
    body = <p className="font-body text-body-md text-muted">Loading your account…</p>;
  } else {
    body = (
      <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md" noValidate>
        <div className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
            {updatedTerms ? 'Updated terms' : 'One last step'}
          </span>
          <h1 className="font-headline text-headline-md text-cloud">
            {updatedTerms ? 'We’ve updated our Terms and Privacy Notice' : 'Before you start'}
          </h1>
          <p className="font-body text-body-md text-muted">
            {updatedTerms
              ? 'Please review and accept them to keep using HunchLabs.'
              : 'HunchLabs is for adults. Please confirm your age and accept our Terms and Privacy Notice.'}
          </p>
        </div>

        <ConsentFields
          idPrefix="consent"
          ageConfirmed={ageConfirmed}
          onAgeConfirmedChange={(next) => {
            setAgeConfirmed(next);
            if (next) setConsentError(null);
          }}
          marketing={marketing}
          onMarketingChange={setMarketing}
          showMarketing={!updatedTerms}
          error={consentError}
        />

        <AuthAlert message={error} />

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <Button type="submit" loading={saving}>
            Agree and continue
          </Button>
          <Button type="button" variant="ghost" loading={declining} onClick={() => void decline()}>
            {updatedTerms ? 'Sign out' : 'Don’t create an account'}
          </Button>
        </div>
        <p className="font-body text-body-sm text-muted">
          If you don’t continue, we’ll sign you out. Sign-ups that aren’t completed are deleted after 7 days.
        </p>
      </form>
    );
  }

  return <OnboardingShell>{body}</OnboardingShell>;
}

export default function OnboardingConsentPage() {
  return (
    <Suspense fallback={<OnboardingShell>Loading…</OnboardingShell>}>
      <ConsentContent />
    </Suspense>
  );
}

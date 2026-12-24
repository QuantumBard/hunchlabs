'use client';

import type { FormEvent } from 'react';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { CheckCircle2, ShoppingBag, Store } from 'lucide-react';
import type { MeDto, UserIntent } from '@hunchlabs/contracts';
import { Button, Input, Select } from '@hunchlabs/ui';
import { AuthAlert } from '@/components/auth/auth-nav';
import { ContactVerifier } from '@/components/auth/contact-verifier';
import { INDIAN_STATE_OPTIONS } from '@/components/auth/india-states';
import { OnboardingShell } from '@/components/auth/onboarding-shell';
import { maskContact } from '@/lib/auth-flow';
import { apiRequest } from '@/lib/session/api';
import { describeAuthError } from '@/lib/session/auth-errors';
import { needsBootstrap } from '@/lib/session/bootstrap';
import { parseIntent, safeRedirectPath, signInHref, withQuery } from '@/lib/session/post-auth-router';
import { loadMe, useMe } from '@/lib/session/use-me';
import { getAccessToken, useSession } from '@/lib/session/use-session';

type Path = 'choose' | 'buyer' | 'seller';
type SellerStep = 'name' | 'verify' | 'workspace';

const BUYER_STEPS = [
  { id: 'intent', label: 'Get started' },
  { id: 'details', label: 'Your details' },
];
const SELLER_STEPS = [
  { id: 'intent', label: 'Get started' },
  { id: 'name', label: 'Your name' },
  { id: 'verify', label: 'Verify contacts' },
  { id: 'workspace', label: 'Workspace' },
];
const SELLER_STEP_INDEX: Record<SellerStep, number> = { name: 1, verify: 2, workspace: 3 };

async function patchMe(body: { name?: string; primaryIntent?: UserIntent }): Promise<MeDto> {
  const token = await getAccessToken();
  await apiRequest<unknown>('/me', { method: 'PATCH', accessToken: token, body });
  return loadMe();
}

function ChoiceCard({
  icon,
  title,
  body,
  onClick,
  disabled,
}: {
  icon: 'buyer' | 'seller';
  title: string;
  body: string;
  onClick: () => void;
  disabled: boolean;
}) {
  const Icon = icon === 'buyer' ? ShoppingBag : Store;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="text-left rounded-md border border-slate bg-obsidian p-gutter-md hover:border-accent-red focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red disabled:opacity-60"
    >
      <Icon className="w-5 h-5 text-accent-red mb-gutter-sm" aria-hidden="true" />
      <span className="font-title text-title-md text-cloud block">{title}</span>
      <span className="font-body text-body-sm text-muted">{body}</span>
    </button>
  );
}

function VerifiedRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-gutter-sm rounded-sm border border-slate bg-obsidian p-gutter-sm">
      <CheckCircle2 className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
      <span className="font-body text-body-md text-cloud">
        {label}: {maskContact(value)}
      </span>
      <span className="ml-auto font-label text-label-sm text-muted">Verified</span>
    </div>
  );
}

function OnboardingContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirect = safeRedirectPath(searchParams.get('redirect'));
  const intentParam = parseIntent(searchParams.get('intent'));
  const verifyStep = searchParams.get('step') === 'verify';
  const session = useSession();
  const { me, status, error: meError, refresh } = useMe();

  const [path, setPath] = useState<Path>(() =>
    verifyStep || intentParam === 'SELLER' ? 'seller' : intentParam === 'BUYER' ? 'buyer' : 'choose',
  );
  const [sellerStep, setSellerStep] = useState<SellerStep>(verifyStep ? 'verify' : 'name');
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mustConsent = Boolean(me && needsBootstrap(me));

  useEffect(() => {
    if (!mustConsent) return;
    const here = `/onboarding${searchParams.toString() ? `?${searchParams.toString()}` : ''}`;
    router.replace(withQuery('/onboarding/consent', { redirect: here }));
  }, [mustConsent, router, searchParams]);

  const name = nameDraft ?? me?.user?.name ?? '';
  const done = redirect ?? '/';

  async function choose(intent: UserIntent, next: Path | 'leave') {
    setSaving(true);
    setError(null);
    try {
      await patchMe({ primaryIntent: intent });
      if (next === 'leave') {
        router.replace(done);
        return;
      }
      setPath(next);
    } catch (chooseError) {
      setError(describeAuthError(chooseError).message);
    } finally {
      setSaving(false);
    }
  }

  async function saveBuyer(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const trimmedName = name.trim();
    const trimmedCity = city.trim();
    if (!trimmedName) {
      setError('Enter your name.');
      return;
    }
    setSaving(true);
    try {
      const token = await getAccessToken();
      const body: { name?: string; primaryIntent?: UserIntent } = {};
      if (trimmedName !== me?.user?.name) body.name = trimmedName.slice(0, 160);
      if (!me?.user?.primaryIntent) body.primaryIntent = 'BUYER';
      if (Object.keys(body).length > 0) {
        await apiRequest<unknown>('/me', { method: 'PATCH', accessToken: token, body });
      }
      if (trimmedCity || stateCode) {
        await apiRequest<unknown>('/me/buyer-profile', {
          method: 'PUT',
          accessToken: token,
          body: {
            ...(trimmedCity ? { city: trimmedCity.slice(0, 80) } : {}),
            ...(stateCode ? { stateCode } : {}),
          },
        });
      }
      await loadMe().catch(() => null);
      router.replace(done);
    } catch (saveError) {
      setError(describeAuthError(saveError).message);
      setSaving(false);
    }
  }

  async function saveSellerName(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Enter your name.');
      return;
    }
    setSaving(true);
    try {
      const body: { name?: string; primaryIntent?: UserIntent } = { primaryIntent: 'SELLER' };
      if (trimmedName !== me?.user?.name) body.name = trimmedName.slice(0, 160);
      await patchMe(body);
      setSellerStep('verify');
    } catch (saveError) {
      setError(describeAuthError(saveError).message);
    } finally {
      setSaving(false);
    }
  }

  if (session.status === 'unauthenticated') {
    return (
      <OnboardingShell>
        <h1 className="font-headline text-headline-md text-cloud">Sign in to continue</h1>
        <Link
          href={signInHref({ redirect: '/onboarding' })}
          className="self-start font-label text-label-sm text-accent-red hover:text-cloud"
        >
          Sign in
        </Link>
      </OnboardingShell>
    );
  }

  if (!me || mustConsent) {
    return (
      <OnboardingShell>
        {status === 'error' ? (
          <>
            <h1 className="font-headline text-headline-md text-cloud">We couldn’t load your account</h1>
            <AuthAlert message={meError ? describeAuthError(meError).message : null} />
            <Button className="self-start" onClick={() => void refresh()}>
              Try again
            </Button>
          </>
        ) : (
          <p className="font-body text-body-md text-muted">Loading your account…</p>
        )}
      </OnboardingShell>
    );
  }

  const user = me.user;
  const phoneVerified = Boolean(user?.phoneVerified && user.phone);
  const emailVerified = Boolean(user?.emailVerified && user.email);

  if (path === 'choose') {
    return (
      <OnboardingShell steps={BUYER_STEPS} activeIndex={0}>
        <section className="flex flex-col gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <h1 className="font-headline text-headline-md text-cloud">How will you use HunchLabs?</h1>
            <p className="font-body text-body-md text-muted">
              One account does both. This only decides where we take you first.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
            <ChoiceCard
              icon="buyer"
              title="Buy"
              body="Pre-order products from Indian makers. Automatic full refund if a batch goal isn’t met."
              onClick={() => void choose('BUYER', 'buyer')}
              disabled={saving}
            />
            <ChoiceCard
              icon="seller"
              title="Sell"
              body="Run a pre-order batch: set a batch goal and a pre-order price, and ship together."
              onClick={() => void choose('SELLER', 'seller')}
              disabled={saving}
            />
          </div>
          <AuthAlert message={error} />
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-t border-slate pt-gutter-md">
            <p className="font-body text-body-sm text-muted">You can start selling anytime later.</p>
            <Button variant="ghost" loading={saving} onClick={() => void choose('BUYER', 'leave')}>
              Not now
            </Button>
          </div>
        </section>
      </OnboardingShell>
    );
  }

  if (path === 'buyer') {
    return (
      <OnboardingShell steps={BUYER_STEPS} activeIndex={1}>
        <form onSubmit={saveBuyer} className="flex flex-col gap-gutter-md" noValidate>
          <div className="flex flex-col gap-gutter-xs">
            <h1 className="font-headline text-headline-md text-cloud">Your details</h1>
            <p className="font-body text-body-md text-muted">
              Your name appears on orders. City and state are optional and help us show batches that deliver to
              you.
            </p>
          </div>
          <Input
            id="buyer-name"
            label="Your name"
            autoComplete="name"
            value={name}
            onChange={(event) => setNameDraft(event.target.value)}
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
            <Input
              id="buyer-city"
              label="City (optional)"
              autoComplete="address-level2"
              value={city}
              onChange={(event) => setCity(event.target.value)}
            />
            <Select
              id="buyer-state"
              label="State (optional)"
              value={stateCode}
              onChange={(event) => setStateCode(event.target.value)}
            >
              <option value="">Select a state</option>
              {INDIAN_STATE_OPTIONS.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.name}
                </option>
              ))}
            </Select>
          </div>
          <AuthAlert message={error} />
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <Button type="submit" loading={saving}>
              Save and continue
            </Button>
            <Button type="button" variant="ghost" onClick={() => router.replace(done)}>
              Skip for now
            </Button>
          </div>
        </form>
      </OnboardingShell>
    );
  }

  return (
    <OnboardingShell steps={SELLER_STEPS} activeIndex={SELLER_STEP_INDEX[sellerStep]}>
      {sellerStep === 'name' ? (
        <form onSubmit={saveSellerName} className="flex flex-col gap-gutter-md" noValidate>
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">Step 1 of 3</span>
            <h1 className="font-headline text-headline-md text-cloud">Your name</h1>
            <p className="font-body text-body-md text-muted">
              Your name is shown to your team. You’ll name your brand when you set up your workspace.
            </p>
          </div>
          <Input
            id="seller-name"
            label="Your name"
            autoComplete="name"
            value={name}
            onChange={(event) => setNameDraft(event.target.value)}
            required
          />
          <AuthAlert message={error} />
          <Button type="submit" loading={saving} className="self-start">
            Continue
          </Button>
        </form>
      ) : null}

      {sellerStep === 'verify' ? (
        <section className="flex flex-col gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">Step 2 of 3</span>
            <h1 className="font-headline text-headline-md text-cloud">Verify your mobile and email</h1>
            <p className="font-body text-body-md text-muted">
              Sellers need both, so buyers and HunchLabs can reach you about orders and payouts.
            </p>
          </div>

          {phoneVerified && user?.phone ? (
            <VerifiedRow label="Mobile" value={user.phone} />
          ) : (
            <div className="flex flex-col gap-gutter-xs">
              <h2 className="font-title text-title-md text-cloud">Mobile number</h2>
              <ContactVerifier field="phone" me={me} idPrefix="onb-phone" onDone={() => undefined} />
            </div>
          )}

          {emailVerified && user?.email ? (
            <VerifiedRow label="Email" value={user.email} />
          ) : (
            <div className="flex flex-col gap-gutter-xs">
              <h2 className="font-title text-title-md text-cloud">Email address</h2>
              <ContactVerifier field="email" me={me} idPrefix="onb-email" onDone={() => undefined} />
            </div>
          )}

          <Button
            className="self-start"
            disabled={!phoneVerified || !emailVerified}
            onClick={() => setSellerStep('workspace')}
          >
            Continue
          </Button>
        </section>
      ) : null}

      {sellerStep === 'workspace' ? (
        <section className="flex flex-col gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">Step 3 of 3</span>
            <h1 className="font-headline text-headline-md text-cloud">Set up your seller workspace</h1>
            <p className="font-body text-body-md text-muted">
              Next, name your brand and add your business details. You can invite your team afterwards.
            </p>
          </div>
          <Link
            href="/workspace/new?intent=seller"
            className="self-start inline-flex items-center justify-center min-h-[44px] rounded-full bg-dark-primary text-dark-on-primary px-gutter-lg font-label text-label-lg hover:bg-signal-red"
          >
            Set up my workspace
          </Link>
        </section>
      ) : null}
    </OnboardingShell>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={<OnboardingShell>Loading…</OnboardingShell>}>
      <OnboardingContent />
    </Suspense>
  );
}

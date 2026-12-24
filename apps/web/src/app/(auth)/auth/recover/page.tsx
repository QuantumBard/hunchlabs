'use client';

import type { FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { KeyRound, MessageSquareText, Smartphone } from 'lucide-react';
import { Button, Card, Input } from '@hunchlabs/ui';
import { AuthAlert, AuthNotice } from '@/components/auth/auth-nav';
import { captchaOption, isTurnstileEnabled, TurnstileWidget } from '@/components/auth/turnstile-widget';
import { parseContact, savePendingVerification } from '@/lib/auth-flow';
import { describeAuthError } from '@/lib/session/auth-errors';
import { requireSupabase, useSession } from '@/lib/session/use-session';

/** "Can't sign in?" (Plan 01 §4.3): code sign-in first, password reset for email accounts, lost phone help. */
export default function RecoverPage() {
  const router = useRouter();
  const { configured } = useSession();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const parsed = parseContact(email);
    if (!parsed || parsed.channel !== 'email') {
      setError('Enter the email address you use with HunchLabs.');
      return;
    }
    if (isTurnstileEnabled() && !captchaToken) {
      setError('Complete the security check first.');
      return;
    }
    setLoading(true);
    try {
      const supabase = requireSupabase();
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(parsed.value, {
        redirectTo: `${window.location.origin}/auth/callback?next=%2Faccount%2Fsecurity`,
        ...captchaOption(captchaToken),
      });
      if (resetError) throw resetError;
      savePendingVerification({ contact: parsed.value, channel: 'email', flow: 'recover', sentAt: Date.now() });
      router.push('/auth/reset');
    } catch (submitError) {
      setError(describeAuthError(submitError).message);
      setCaptchaReset((value) => value + 1);
      setLoading(false);
    }
  }

  return (
    <Card variant="elevated" redEdge className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-lg">
      <div className="flex flex-col gap-gutter-xs">
        <h1 className="font-headline text-headline-md text-cloud">Can’t sign in?</h1>
        <p className="font-body text-body-md text-muted">Pick the option that fits.</p>
      </div>

      <section className="flex flex-col gap-gutter-sm" aria-labelledby="recover-otp">
        <div className="flex items-center gap-gutter-sm">
          <MessageSquareText className="w-4 h-4 text-accent-red" aria-hidden="true" />
          <h2 id="recover-otp" className="font-title text-title-md text-cloud">
            Sign in with a one-time code
          </h2>
        </div>
        <p className="font-body text-body-md text-muted">
          Most HunchLabs accounts don’t need a password. Enter your mobile number or email and we’ll send you a
          6-digit code.
        </p>
        <Link
          href="/auth/signin"
          className="self-start font-label text-label-sm text-accent-red hover:text-cloud"
        >
          Sign in with a code
        </Link>
      </section>

      <section className="flex flex-col gap-gutter-sm border-t border-slate pt-gutter-md" aria-labelledby="recover-password">
        <div className="flex items-center gap-gutter-sm">
          <KeyRound className="w-4 h-4 text-accent-red" aria-hidden="true" />
          <h2 id="recover-password" className="font-title text-title-md text-cloud">
            Reset your password
          </h2>
        </div>
        <p className="font-body text-body-md text-muted">
          For accounts with an email and password. If an account uses this email, we’ll email you a code to set
          a new password.
        </p>
        {!configured ? <AuthNotice message={describeAuthError('auth_not_configured').message} /> : null}
        <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-sm" noValidate>
          <Input
            id="recover-email"
            type="email"
            label="Email address"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <TurnstileWidget onToken={setCaptchaToken} action="recover" resetSignal={captchaReset} />
          <AuthAlert message={error} />
          <Button type="submit" loading={loading} disabled={!configured} className="w-full">
            Email me a code
          </Button>
        </form>
      </section>

      <section className="flex flex-col gap-gutter-sm border-t border-slate pt-gutter-md" aria-labelledby="recover-phone">
        <div className="flex items-center gap-gutter-sm">
          <Smartphone className="w-4 h-4 text-accent-red" aria-hidden="true" />
          <h2 id="recover-phone" className="font-title text-title-md text-cloud">
            Lost access to your mobile number?
          </h2>
        </div>
        <p className="font-body text-body-md text-muted">
          If you also added an email, sign in with it and change your number in Account → Profile. Otherwise,
          contact HunchLabs support from the{' '}
          <Link href="/faq" className="text-accent-red hover:text-cloud">
            Help page
          </Link>
          . We’ll confirm your identity before moving your account to a new number, and we’ll never ask for a
          sign-in code.
        </p>
      </section>
    </Card>
  );
}

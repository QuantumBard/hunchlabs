'use client';

/**
 * Unified "continue" form (Plan 01 §4.1, K-2): one field for an Indian mobile number or an email,
 * a one-time code for both, `shouldCreateUser: true` on both tabs so the form never reveals
 * whether an account exists. The create-account tab collects the unticked 18+/Terms consent;
 * the verify page bootstraps with it right after the code is accepted.
 */
import type { FormEvent, ReactNode } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button, Card, Input } from '@hunchlabs/ui';
import { AuthAlert, AuthEntrySwitch, AuthNotice, AuthStepIndicator } from '@/components/auth/auth-nav';
import { ConsentFields } from '@/components/auth/consent-fields';
import { PasswordField } from '@/components/auth/password-field';
import { captchaOption, isTurnstileEnabled, TurnstileWidget } from '@/components/auth/turnstile-widget';
import { parseContact, savePendingVerification, type PendingConsent } from '@/lib/auth-flow';
import { describeAuthError, sanitiseErrorCode } from '@/lib/session/auth-errors';
import type { MarketingChoice } from '@/lib/session/bootstrap';
import { continueHref, parseIntent, safeRedirectPath, withQuery } from '@/lib/session/post-auth-router';
import { requireSupabase, useSession } from '@/lib/session/use-session';

export type AuthMode = 'signin' | 'signup';

export interface AuthViewProps {
  onSwitchMode?: ((mode: AuthMode) => void) | undefined;
}

export function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12z"
      />
      <path
        fill="#34A853"
        d="M3.6 7.4l3.2 2.3C7.7 7.6 9.7 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5c-3.7 0-6.9 2.1-8.4 4.9z"
      />
      <path
        fill="#FBBC05"
        d="M12 21.5c2.5 0 4.7-.8 6.3-2.3l-3-2.5c-.8.6-1.9 1-3.3 1-3.8 0-5.1-2.5-5.4-3.8l-3.2 2.5c1.5 2.9 4.6 5.1 8.6 5.1z"
      />
      <path
        fill="#4285F4"
        d="M21.1 12.3c0-.6-.1-1.1-.2-1.6H12v3.9h5.4c-.3 1.4-1.1 2.4-2.1 3.1l3 2.5c1.8-1.6 2.8-4.1 2.8-7.9z"
      />
    </svg>
  );
}

export function OrDivider() {
  return (
    <div className="flex items-center gap-gutter-sm" aria-hidden="true">
      <div className="flex-1 h-px bg-slate" />
      <span className="font-label text-label-sm text-muted uppercase tracking-wider">or</span>
      <div className="flex-1 h-px bg-slate" />
    </div>
  );
}

function ModeLink({
  to,
  query,
  onSwitchMode,
  children,
}: {
  to: AuthMode;
  query: string;
  onSwitchMode?: ((mode: AuthMode) => void) | undefined;
  children: ReactNode;
}) {
  const className = 'text-accent-red hover:text-cloud font-label';
  if (onSwitchMode) {
    return (
      <a
        href={`#${to}`}
        onClick={(event) => {
          event.preventDefault();
          window.history.replaceState(null, '', `#${to}`);
          onSwitchMode(to);
        }}
        className={className}
      >
        {children}
      </a>
    );
  }
  return (
    <Link href={`/auth/${to}${query ? `?${query}` : ''}`} className={className}>
      {children}
    </Link>
  );
}

function hasMarketing(choice: MarketingChoice): boolean {
  return Boolean(choice.email || choice.whatsapp || choice.sms);
}

export function ContinueForm({ mode, onSwitchMode }: { mode: AuthMode } & AuthViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { configured } = useSession();
  const redirect = safeRedirectPath(searchParams.get('redirect'));
  const intent = parseIntent(searchParams.get('intent'));
  const errorCode = sanitiseErrorCode(searchParams.get('error'));

  const [contact, setContact] = useState('');
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [marketing, setMarketing] = useState<MarketingChoice>({});
  const [usePassword, setUsePassword] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(errorCode ? describeAuthError(errorCode).message : null);
  const [consentError, setConsentError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);

  const parsed = parseContact(contact);
  const looksLikeEmail = contact.includes('@');
  const passwordMode = mode === 'signin' && usePassword && looksLikeEmail;
  const query = withQuery('', { redirect, intent: intent?.toLowerCase() }).replace(/^\?/, '');
  const idPrefix = mode === 'signup' ? 'su' : 'si';

  function startGoogle() {
    router.push(
      withQuery('/auth/google', {
        redirect,
        intent: intent?.toLowerCase(),
        login_hint: parsed?.channel === 'email' ? parsed.value : null,
      }),
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setConsentError(null);
    if (!configured) {
      setError(describeAuthError('auth_not_configured').message);
      return;
    }
    if (!parsed) {
      setError('Enter a 10-digit Indian mobile number or an email address.');
      return;
    }
    if (mode === 'signup' && !ageConfirmed) {
      setConsentError('Tick this box to confirm you’re 18 or older and agree to the Terms and Privacy Notice.');
      return;
    }
    if (passwordMode && !password) {
      setError('Enter your password, or use a one-time code instead.');
      return;
    }
    if (isTurnstileEnabled() && !captchaToken) {
      setError('Complete the security check first.');
      return;
    }

    setLoading(true);
    try {
      const supabase = requireSupabase();
      if (passwordMode && parsed.channel === 'email') {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: parsed.value,
          password,
          options: captchaOption(captchaToken),
        });
        if (signInError) throw signInError;
        router.replace(continueHref({ redirect, intent }));
        return;
      }

      const { error: otpError } =
        parsed.channel === 'sms'
          ? await supabase.auth.signInWithOtp({
              phone: parsed.value,
              options: { shouldCreateUser: true, channel: 'sms', ...captchaOption(captchaToken) },
            })
          : await supabase.auth.signInWithOtp({
              email: parsed.value,
              options: {
                shouldCreateUser: true,
                emailRedirectTo: `${window.location.origin}${withQuery('/auth/callback', {
                  next: redirect,
                  intent: intent?.toLowerCase(),
                })}`,
                ...captchaOption(captchaToken),
              },
            });
      if (otpError) throw otpError;

      const consent: PendingConsent | undefined =
        mode === 'signup' ? { ageConfirmed: true, ...(hasMarketing(marketing) ? { marketing } : {}) } : undefined;
      savePendingVerification({
        contact: parsed.value,
        channel: parsed.channel,
        flow: mode,
        ...(consent ? { consent } : {}),
        ...(redirect ? { redirect } : {}),
        ...(intent ? { intent } : {}),
        sentAt: Date.now(),
      });
      router.push('/auth/verify');
    } catch (submitError) {
      setError(describeAuthError(submitError).message);
      setLoading(false);
      setCaptchaReset((value) => value + 1);
    }
  }

  return (
    <>
      <AuthEntrySwitch active={mode} onSelectMode={onSwitchMode} query={query} />

      <Card variant="elevated" redEdge className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-md text-cloud">
            {mode === 'signup' ? 'Create your account' : 'Sign in to HunchLabs'}
          </h1>
          <p className="font-body text-body-md text-muted">
            {mode === 'signup'
              ? 'One account to pre-order and to sell. We’ll text or email you a 6-digit code.'
              : 'Use your mobile number or email. We’ll send you a 6-digit code.'}
          </p>
        </div>

        <AuthStepIndicator step={1} />

        {!configured ? <AuthNotice message={describeAuthError('auth_not_configured').message} /> : null}

        <Button type="button" variant="secondary" icon={<GoogleMark />} onClick={startGoogle} className="w-full">
          Continue with Google
        </Button>

        <OrDivider />

        <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md" noValidate>
          <Input
            id={`${idPrefix}-contact`}
            name="contact"
            label="Mobile number or email"
            placeholder="98765 43210 or you@example.com"
            required
            autoComplete="username"
            value={contact}
            onChange={(event) => setContact(event.target.value)}
            hint="Indian mobile numbers (+91) only."
          />

          {passwordMode ? (
            <PasswordField
              id={`${idPrefix}-password`}
              label="Password"
              value={password}
              onChange={setPassword}
              autoComplete="current-password"
              placeholder="Your password"
              labelAction={
                <Link
                  href="/auth/recover"
                  className="font-label text-label-sm text-accent-red hover:text-cloud transition-colors"
                >
                  Forgot password?
                </Link>
              }
            />
          ) : null}

          {mode === 'signin' && looksLikeEmail ? (
            <button
              type="button"
              onClick={() => setUsePassword((value) => !value)}
              className="self-start font-label text-label-sm text-accent-red hover:text-cloud"
            >
              {usePassword ? 'Use a one-time code instead' : 'Use a password instead'}
            </button>
          ) : null}

          {mode === 'signup' ? (
            <ConsentFields
              idPrefix={idPrefix}
              ageConfirmed={ageConfirmed}
              onAgeConfirmedChange={(next) => {
                setAgeConfirmed(next);
                if (next) setConsentError(null);
              }}
              marketing={marketing}
              onMarketingChange={setMarketing}
              error={consentError}
            />
          ) : null}

          <TurnstileWidget onToken={setCaptchaToken} action={mode} resetSignal={captchaReset} />

          <AuthAlert message={error} />

          <Button type="submit" loading={loading} disabled={!configured} className="w-full">
            {passwordMode ? 'Sign in' : 'Send code'}
          </Button>

          <div className="flex flex-col items-center gap-gutter-xs pt-gutter-xs border-t border-slate font-body text-body-md text-muted text-center">
            {mode === 'signin' ? (
              <>
                <span>
                  New to HunchLabs?{' '}
                  <ModeLink to="signup" query={query} onSwitchMode={onSwitchMode}>
                    Create account
                  </ModeLink>
                </span>
                <Link href="/auth/recover" className="font-label text-label-sm text-muted hover:text-cloud">
                  Can’t sign in?
                </Link>
              </>
            ) : (
              <span>
                Already have an account?{' '}
                <ModeLink to="signin" query={query} onSwitchMode={onSwitchMode}>
                  Sign in
                </ModeLink>
              </span>
            )}
          </div>
        </form>
      </Card>
    </>
  );
}

export function SignInView({ onSwitchMode }: AuthViewProps) {
  return <ContinueForm mode="signin" onSwitchMode={onSwitchMode} />;
}

export function SignUpView({ onSwitchMode }: AuthViewProps) {
  return <ContinueForm mode="signup" onSwitchMode={onSwitchMode} />;
}

'use client';

import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Button, Card, CheckboxField, Input, OtpInput } from '@hunchlabs/ui';
import { AuthAlert, AuthEntrySwitch } from '@/components/auth/auth-nav';
import { PasswordField } from '@/components/auth/password-field';
import { useWorkspace } from '@/hooks/use-workspace';
import {
  deriveNameFromContact,
  hasCompletedOnboardingForContact,
  hasSellerAccountForContact,
  isValidContact,
} from '@/lib/auth-flow';

export interface AuthViewProps {
  onSwitchMode?: ((mode: 'signin' | 'signup') => void) | undefined;
}

function GoogleMark() {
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

function GoogleRedirectButton({
  mode,
  loading,
  onClick,
}: {
  mode: 'signin' | 'signup';
  loading: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="secondary"
      loading={loading}
      icon={<GoogleMark />}
      onClick={onClick}
      className="w-full"
    >
      {mode === 'signup' ? 'Sign up with Google' : 'Continue with Google'}
    </Button>
  );
}

function OrDivider() {
  return (
    <div className="flex items-center gap-gutter-sm" aria-hidden="true">
      <div className="flex-1 h-px bg-slate" />
      <span className="font-label text-label-sm text-muted uppercase tracking-wider">or</span>
      <div className="flex-1 h-px bg-slate" />
    </div>
  );
}

export function SignInView({ onSwitchMode }: AuthViewProps) {
  const router = useRouter();
  const { snapshot, signInDemo } = useWorkspace();

  const [contact, setContact] = useState('');
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  function completeSignIn(emailOrPhone: string) {
    const isSeller = hasSellerAccountForContact(emailOrPhone, snapshot);
    if (!isSeller) {
      signInDemo(deriveNameFromContact(emailOrPhone), emailOrPhone, {
        accountType: 'BUYER',
        enableBoth: false,
      });
      router.push('/studies');
      return;
    }

    const onboarded = hasCompletedOnboardingForContact(emailOrPhone, snapshot);
    signInDemo(deriveNameFromContact(emailOrPhone), emailOrPhone, {
      accountType: 'SELLER',
      enableBoth: true,
      onboardingCompleted: onboarded,
    });
    router.push(onboarded ? '/workspace' : '/onboarding');
  }

  function handleGoogleRedirect() {
    setFormError(null);
    setGoogleLoading(true);
    const params = new URLSearchParams({ flow: 'signin' });
    const trimmed = contact.trim();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      params.set('contact', trimmed);
    }
    router.push(`/auth/google?${params.toString()}`);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isValidContact(contact) || !password.trim()) {
      setFormError('Enter a valid work email or +91 phone and your password.');
      return;
    }
    setFormError(null);
    setLoading(true);
    window.setTimeout(() => {
      setLoading(false);
      completeSignIn(contact);
    }, 250);
  }

  return (
    <>
      <AuthEntrySwitch active="signin" onSelectMode={onSwitchMode} />

      <Card
        variant="elevated"
        redEdge
        className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md"
      >
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-md text-cloud">Sign in to HunchLabs</h1>
          <p className="font-body text-body-md text-muted">
            Access your pre-order reservations, escrow receipts, and seller batches.
          </p>
        </div>

        <GoogleRedirectButton
          mode="signin"
          loading={googleLoading}
          onClick={handleGoogleRedirect}
        />

        <OrDivider />

        <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md" noValidate>
          <Input
            id="si-contact"
            label="Work email or phone"
            placeholder="you@company.com or +91 98765 43210"
            required
            autoComplete="username"
            value={contact}
            onChange={(e) => setContact(e.target.value)}
          />

          <PasswordField
            id="si-pass"
            label="Password"
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
            placeholder="Enter your password"
            labelAction={
              <Link
                href="/auth/recover"
                className="font-label text-label-sm text-accent-red hover:text-cloud transition-colors"
              >
                Forgot password?
              </Link>
            }
          />

          <AuthAlert message={formError} />

          <Button type="submit" loading={loading} className="w-full">
            Sign in
          </Button>

          <p className="text-center font-body text-body-md text-muted pt-gutter-xs border-t border-slate">
            New to HunchLabs?{' '}
            {onSwitchMode ? (
              <a
                href="#signup"
                onClick={(e) => {
                  e.preventDefault();
                  window.history.replaceState(null, '', '#signup');
                  onSwitchMode('signup');
                }}
                className="text-accent-red hover:text-cloud font-label"
              >
                Create account
              </a>
            ) : (
              <Link href="/auth/signup" className="text-accent-red hover:text-cloud font-label">
                Create account
              </Link>
            )}
          </p>
        </form>
      </Card>
    </>
  );
}

export function SignUpView({ onSwitchMode }: AuthViewProps) {
  const router = useRouter();
  const { signInDemo, notify } = useWorkspace();

  const [contact, setContact] = useState('');
  const [consent, setConsent] = useState(true);
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState('482910');
  const [timer, setTimer] = useState(28);
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  useEffect(() => {
    if (!otpSent || timer <= 0) return;
    const id = window.setInterval(() => setTimer((t) => Math.max(0, t - 1)), 1000);
    return () => window.clearInterval(id);
  }, [otpSent, timer]);

  function handleGoogleSignUpRedirect() {
    setFormError(null);
    setGoogleLoading(true);
    const params = new URLSearchParams({ flow: 'signup' });
    const trimmedContact = contact.trim();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedContact)) {
      params.set('contact', trimmedContact);
    }
    router.push(`/auth/google?${params.toString()}`);
  }

  function handleSendOtp(e: FormEvent) {
    e.preventDefault();
    if (!isValidContact(contact) || !consent) {
      setFormError('Please enter a valid email or +91 phone and accept Terms & Privacy.');
      return;
    }
    setFormError(null);
    setLoading(true);
    window.setTimeout(() => {
      setLoading(false);
      setOtp('482910');
      setTimer(28);
      setOtpSent(true);
      notify('Verification code sent.');
    }, 250);
  }

  function handleVerifyOtp(e: FormEvent) {
    e.preventDefault();
    if (otp.length !== 6) {
      setFormError('Please enter all 6 digits of your verification code.');
      return;
    }
    setFormError(null);
    setLoading(true);
    window.setTimeout(() => {
      setLoading(false);
      const trimmedContact = contact.trim();
      signInDemo(deriveNameFromContact(trimmedContact), trimmedContact, {
        accountType: 'BUYER',
        enableBoth: false,
        onboardingCompleted: false,
      });
      router.push('/onboarding');
    }, 250);
  }

  return (
    <>
      <AuthEntrySwitch active="signup" onSelectMode={onSwitchMode} />

      <Card
        variant="elevated"
        redEdge
        className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md"
      >
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-md text-cloud">Create your account</h1>
          <p className="font-body text-body-md text-muted">
            Create one account, then choose Buyer or Seller during onboarding.
          </p>
        </div>

        {!otpSent ? (
          <>
            <GoogleRedirectButton
              mode="signup"
              loading={googleLoading}
              onClick={handleGoogleSignUpRedirect}
            />

            <OrDivider />

            <form onSubmit={handleSendOtp} className="flex flex-col gap-gutter-md" noValidate>
              <Input
                id="su-contact"
                label="Work email or Indian phone (+91)"
                placeholder="you@company.com or +91 98765 43210"
                required
                autoComplete="username"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
              />

              <CheckboxField
                id="su-consent"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                label={
                  <span>
                    I accept the{' '}
                    <Link href="/legal#terms" className="text-accent-red underline">
                      Terms of Service
                    </Link>{' '}
                    and{' '}
                    <Link href="/legal#privacy" className="text-accent-red underline">
                      Privacy Policy
                    </Link>
                    .
                  </span>
                }
              />

              <AuthAlert message={formError} />

              <Button type="submit" loading={loading} className="w-full">
                Send verification code
              </Button>
            </form>
          </>
        ) : (
          <form onSubmit={handleVerifyOtp} className="flex flex-col gap-gutter-md" noValidate>
            <p className="font-body text-body-md text-muted">
              Enter the 6-digit code sent to{' '}
              <strong className="text-cloud">{contact.trim()}</strong>.
            </p>

            <button
              type="button"
              onClick={() => {
                setOtpSent(false);
                setFormError(null);
              }}
              className="self-start inline-flex items-center gap-1 font-label text-label-sm text-accent-red hover:text-cloud"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Change email or phone</span>
            </button>

            <OtpInput value={otp} onChange={setOtp} />

            <div className="flex items-center justify-between gap-gutter-xs font-label text-label-sm">
              {timer > 0 ? (
                <span className="text-muted tabular-nums">Resend available in {timer}s</span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setTimer(28);
                    notify('New verification code sent.');
                  }}
                  className="text-accent-red hover:text-cloud"
                >
                  Resend code
                </button>
              )}
            </div>

            <AuthAlert message={formError} />

            <Button type="submit" loading={loading} className="w-full">
              Verify &amp; continue
            </Button>
          </form>
        )}

        <p className="text-center font-body text-body-md text-muted pt-gutter-xs border-t border-slate">
          Already have an account?{' '}
          {onSwitchMode ? (
            <a
              href="#signin"
              onClick={(e) => {
                e.preventDefault();
                window.history.replaceState(null, '', '#signin');
                onSwitchMode('signin');
              }}
              className="text-accent-red hover:text-cloud font-label"
            >
              Sign in
            </a>
          ) : (
            <Link href="/auth/signin" className="text-accent-red hover:text-cloud font-label">
              Sign in
            </Link>
          )}
        </p>
      </Card>
    </>
  );
}

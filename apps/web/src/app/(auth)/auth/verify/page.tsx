'use client';

import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { Button, Card, OtpInput } from '@hunchlabs/ui';
import { AuthAlert, AuthStepIndicator } from '@/components/auth/auth-nav';
import { useWorkspace } from '@/hooks/use-workspace';
import {
  clearPendingVerification,
  readPendingVerification,
  type PendingVerification,
} from '@/lib/auth-flow';

export default function VerifyOtpPage() {
  const router = useRouter();
  const { signInDemo, notify } = useWorkspace();

  const [pending, setPending] = useState<PendingVerification | null>(null);
  const [checkedSession, setCheckedSession] = useState(false);
  const [otp, setOtp] = useState('482910');
  const [timer, setTimer] = useState(28);
  const [otpAlert, setOtpAlert] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    queueMicrotask(() => {
      setPending(readPendingVerification());
      setCheckedSession(true);
    });
  }, []);

  useEffect(() => {
    if (!pending || timer <= 0) return;
    const id = window.setInterval(() => setTimer((t) => Math.max(0, t - 1)), 1000);
    return () => window.clearInterval(id);
  }, [pending, timer]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!pending) return;
    if (otp.length !== 6) {
      setOtpAlert('Please enter all 6 digits of your verification code.');
      return;
    }
    setOtpAlert(null);
    setLoading(true);
    window.setTimeout(() => {
      setLoading(false);
      clearPendingVerification();
      if (pending.flow === 'recover') {
        notify('Identity verified. You can now sign in.');
        router.push('/auth/signin');
        return;
      }
      signInDemo(pending.name || 'HunchLabs Seller', pending.contact, {
        accountType: 'BUYER',
        enableBoth: false,
        onboardingCompleted: false,
      });
      router.push('/onboarding');
    }, 250);
  }

  return (
    <Card
      variant="elevated"
      redEdge
      className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-lg"
    >
      {!checkedSession ? (
        <div className="py-gutter-xl text-center font-body text-body-md text-muted">
          Checking verification session...
        </div>
      ) : !pending ? (
        <div className="flex flex-col gap-gutter-md">
          <span className="w-11 h-11 rounded-full bg-primary-container border border-accent-red/40 text-accent-red flex items-center justify-center">
            <ShieldAlert className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="flex flex-col gap-gutter-xs">
            <h1 className="font-headline text-headline-md text-cloud">
              No active verification session
            </h1>
            <p className="font-body text-body-md text-muted">
              OTP verification is only available after submitting your account details or requesting
              a password recovery code.
            </p>
          </div>
          <div className="flex flex-col gap-gutter-sm pt-gutter-xs">
            <Link
              href="/auth/signup"
              className="inline-flex items-center justify-center min-h-11 rounded-full bg-dark-primary text-dark-on-primary px-gutter-lg py-2.5 font-label text-label-lg hover:bg-signal-red transition-colors"
            >
              Create buyer or seller account
            </Link>
            <Link
              href="/auth/signin"
              className="inline-flex items-center justify-center min-h-11 rounded-full border border-slate bg-carbon/80 text-cloud px-gutter-lg py-2.5 font-label text-label-lg hover:border-muted transition-colors"
            >
              Back to sign in
            </Link>
          </div>
        </div>
      ) : (
        <>
          <AuthStepIndicator step={2} />

          <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <h1 className="font-headline text-headline-md text-cloud">Verify your code</h1>
              <p className="font-body text-body-md text-muted">
                Enter the 6-digit code sent to{' '}
                <strong className="text-cloud">{pending.contact}</strong>.
              </p>
            </div>

            <Link
              href={pending.flow === 'recover' ? '/auth/recover' : '/auth/signup'}
              onClick={() => clearPendingVerification()}
              className="self-start inline-flex items-center gap-1 font-label text-label-sm text-accent-red hover:text-cloud"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Change email or phone</span>
            </Link>

            <OtpInput value={otp} onChange={setOtp} />

            <div className="flex flex-wrap items-center justify-between gap-gutter-xs font-label text-label-sm">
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
              <div className="flex gap-gutter-sm">
                <button
                  type="button"
                  onClick={() =>
                    setOtpAlert('Code expired (older than 10 minutes). Request a new OTP.')
                  }
                  className="text-muted hover:text-cloud"
                >
                  Test expired
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setOtpAlert('Too many attempts. Please wait 60 seconds before retrying.')
                  }
                  className="text-muted hover:text-cloud"
                >
                  Test rate-limit
                </button>
              </div>
            </div>

            <AuthAlert message={otpAlert} />

            <Button type="submit" loading={loading} className="w-full">
              Verify &amp; continue
            </Button>
          </form>
        </>
      )}
    </Card>
  );
}

'use client';

/**
 * Shared 6-digit code form (Plan 01 §4.1): never prefilled, 60 s resend cooldown, local attempt
 * counter. Verifies with Supabase (`sms`, `email`, `recovery`, `phone_change`, `email_change`)
 * unless a custom `verify` is passed (e.g. a re-authentication nonce).
 */
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { EmailOtpType, MobileOtpType, Session } from '@supabase/supabase-js';
import { Button, OtpInput } from '@hunchlabs/ui';
import { AuthAlert, AuthNotice } from '@/components/auth/auth-nav';
import { TurnstileWidget } from '@/components/auth/turnstile-widget';
import {
  formatIndianMobile,
  isCompleteOtp,
  OTP_ATTEMPTS_BEFORE_HINT,
  RESEND_COOLDOWN_SEC,
  secondsUntilResend,
  type VerificationType,
} from '@/lib/auth-flow';
import { describeAuthError } from '@/lib/session/auth-errors';
import { requireSupabase } from '@/lib/session/use-session';

export async function verifyCodeWithSupabase(
  contact: string,
  type: VerificationType,
  token: string,
): Promise<Session | null> {
  const supabase = requireSupabase();
  const { data, error } = contact.includes('@')
    ? await supabase.auth.verifyOtp({ email: contact, token, type: type as EmailOtpType })
    : await supabase.auth.verifyOtp({ phone: contact, token, type: type as MobileOtpType });
  if (error) throw error;
  return data.session;
}

export interface OtpVerifyFormProps {
  idPrefix?: string;
  /** E.164 phone or email the code was sent to. */
  contact: string;
  type: VerificationType;
  /** When the last code was sent (ms since epoch). */
  sentAt: number;
  /** Sends a new code (the caller updates `sentAt`). Throw to show an error. */
  onResend: (captchaToken: string | null) => Promise<void>;
  /** Runs after the code is accepted. Throw to show an error with a retry button. */
  onVerified: (session: Session | null) => Promise<void> | void;
  onChangeContact?: () => void;
  changeContactLabel?: string;
  submitLabel?: string;
  /** Custom verifier (defaults to Supabase `verifyOtp`). */
  verify?: (code: string) => Promise<Session | null>;
  /** Text above the boxes; defaults to "Enter the 6-digit code sent to …". */
  description?: string;
}

type Phase = 'idle' | 'verifying' | 'finishing';

export function OtpVerifyForm({
  idPrefix = 'otp',
  contact,
  type,
  sentAt,
  onResend,
  onVerified,
  onChangeContact,
  changeContactLabel = 'Change number or email',
  submitLabel = 'Verify & continue',
  verify,
  description,
}: OtpVerifyFormProps) {
  const [code, setCode] = useState('');
  const [attempts, setAttempts] = useState(0);
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const [verifiedSession, setVerifiedSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const interval = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(interval);
    };
  }, []);

  const remaining = now === null ? RESEND_COOLDOWN_SEC : secondsUntilResend(sentAt, now);
  const display = contact.includes('@') ? contact : formatIndianMobile(contact);

  async function finish(session: Session | null) {
    setPhase('finishing');
    setError(null);
    try {
      await onVerified(session);
    } catch (finishError) {
      setError(describeAuthError(finishError).message);
      setPhase('idle');
    }
  }

  async function submit(value: string) {
    if (!isCompleteOtp(value) || phase !== 'idle' || verifiedSession !== undefined) return;
    setPhase('verifying');
    setError(null);
    setNotice(null);
    let session: Session | null;
    try {
      session = verify ? await verify(value) : await verifyCodeWithSupabase(contact, type, value);
    } catch (verifyError) {
      const next = attempts + 1;
      setAttempts(next);
      const friendly = describeAuthError(verifyError);
      const wrongCode = friendly.code === 'otp_expired' || friendly.code === 'mfa_verification_failed';
      setError(
        wrongCode
          ? `Incorrect code (attempt ${next}). Check it and try again${next >= OTP_ATTEMPTS_BEFORE_HINT ? ', or request a new code' : ''}.`
          : friendly.message,
      );
      setCode('');
      setPhase('idle');
      return;
    }
    setVerifiedSession(session);
    await finish(session);
  }

  async function resend() {
    if (remaining > 0 || resending) return;
    setResending(true);
    setError(null);
    setNotice(null);
    try {
      await onResend(captchaToken);
      setAttempts(0);
      setCode('');
      setNotice('We sent a new code.');
    } catch (resendError) {
      setError(describeAuthError(resendError).message);
    } finally {
      setResending(false);
      setCaptchaReset((value) => value + 1);
    }
  }

  function handleChange(next: string) {
    setCode(next);
    if (isCompleteOtp(next)) void submit(next);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (verifiedSession !== undefined) {
      void finish(verifiedSession);
      return;
    }
    void submit(code);
  }

  const busy = phase !== 'idle';
  const verified = verifiedSession !== undefined;

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md" noValidate aria-describedby={`${idPrefix}-desc`}>
      <p id={`${idPrefix}-desc`} className="font-body text-body-md text-muted">
        {description ?? (
          <>
            Enter the 6-digit code sent to <strong className="text-cloud">{display}</strong>.
          </>
        )}
      </p>

      {onChangeContact && !verified ? (
        <button
          type="button"
          onClick={onChangeContact}
          className="self-start inline-flex items-center gap-1 font-label text-label-sm text-accent-red hover:text-cloud"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{changeContactLabel}</span>
        </button>
      ) : null}

      <OtpInput value={code} onChange={handleChange} disabled={busy || verified} />

      {!verified ? (
        <div className="flex flex-col gap-gutter-xs font-label text-label-sm">
          {remaining > 0 ? (
            <span className="text-muted tabular-nums" aria-live="polite">
              You can request a new code in {remaining}s
            </span>
          ) : (
            <>
              <TurnstileWidget onToken={setCaptchaToken} action="otp_resend" resetSignal={captchaReset} />
              <button
                type="button"
                onClick={() => void resend()}
                disabled={resending}
                className="self-start text-accent-red hover:text-cloud disabled:opacity-60"
              >
                {resending ? 'Sending a new code…' : 'Resend code'}
              </button>
            </>
          )}
        </div>
      ) : null}

      <AuthNotice message={notice} />
      <AuthAlert message={error} />

      <Button
        type="submit"
        loading={busy}
        disabled={!verified && !isCompleteOtp(code)}
        className="w-full"
      >
        {verified && error ? 'Try again' : submitLabel}
      </Button>
    </form>
  );
}

'use client';

/**
 * Add or change the phone/email on the signed-in account (Plan 01 §4.2): optional allowance
 * check (`POST /v1/me/contact-change-intent`), Supabase `updateUser`, then a 6-digit code of
 * type `phone_change`/`email_change`. Conflicts use the "already linked" copy.
 */
import type { FormEvent } from 'react';
import { useState } from 'react';
import type { ContactChangeAllowanceDto, MeDto } from '@hunchlabs/contracts';
import { Button, Input } from '@hunchlabs/ui';
import { AuthAlert } from '@/components/auth/auth-nav';
import { OtpVerifyForm } from '@/components/auth/otp-verify-form';
import { ReauthPrompt } from '@/components/auth/reauth-prompt';
import { parseContact } from '@/lib/auth-flow';
import { apiRequest, hasApiErrorCode } from '@/lib/session/api';
import { describeAuthError } from '@/lib/session/auth-errors';
import { loadMe } from '@/lib/session/use-me';
import { getAccessToken, refreshAccessToken, requireSupabase } from '@/lib/session/use-session';

type Step = 'input' | 'reauth' | 'code';

export interface ContactVerifierProps {
  field: 'phone' | 'email';
  /** Current value, if any (shown as the placeholder context). */
  current?: string | null | undefined;
  /** Check the change allowance first (account page). Onboarding adds a first contact without it. */
  checkAllowance?: boolean;
  me?: MeDto | null;
  onDone: () => void | Promise<void>;
  onCancel?: (() => void) | undefined;
  idPrefix?: string;
  submitLabel?: string;
}

function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function ContactVerifier({
  field,
  current,
  checkAllowance = false,
  me = null,
  onDone,
  onCancel,
  idPrefix = `contact-${field}`,
  submitLabel = 'Send code',
}: ContactVerifierProps) {
  const [step, setStep] = useState<Step>('input');
  const [value, setValue] = useState('');
  const [target, setTarget] = useState<string | null>(null);
  const [sentAt, setSentAt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const label = field === 'phone' ? 'Mobile number' : 'Email address';

  async function ensureAllowed(): Promise<boolean> {
    if (!checkAllowance) return true;
    const token = await getAccessToken();
    try {
      const allowance = await apiRequest<ContactChangeAllowanceDto>('/me/contact-change-intent', {
        method: 'POST',
        accessToken: token,
        body: { field },
      });
      if (!allowance.allowed) {
        const when = formatDate(allowance.retryAfter);
        setError(
          `You’ve reached the limit of ${allowance.limit ?? 'allowed'} ${field === 'phone' ? 'mobile number' : 'email'} changes in 30 days.${
            when ? ` You can change it again after ${when}.` : ''
          }`,
        );
        return false;
      }
      return true;
    } catch (allowanceError) {
      if (hasApiErrorCode(allowanceError, 'REAUTH_REQUIRED')) {
        setStep('reauth');
        return false;
      }
      throw allowanceError;
    }
  }

  async function sendCode(next: string) {
    const supabase = requireSupabase();
    const { error: updateError } =
      field === 'phone'
        ? await supabase.auth.updateUser({ phone: next })
        : await supabase.auth.updateUser(
            { email: next },
            { emailRedirectTo: `${window.location.origin}/auth/callback?next=%2Faccount` },
          );
    if (updateError) throw updateError;
    setTarget(next);
    setSentAt(Date.now());
    setStep('code');
  }

  async function submit(normalised: string) {
    setLoading(true);
    setError(null);
    try {
      if (!(await ensureAllowed())) return;
      await sendCode(normalised);
    } catch (sendError) {
      setError(describeAuthError(sendError, { field }).message);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = parseContact(value);
    const wanted = field === 'phone' ? 'sms' : 'email';
    if (!parsed || parsed.channel !== wanted) {
      setError(field === 'phone' ? 'Enter a 10-digit Indian mobile number.' : 'Enter a valid email address.');
      return;
    }
    if (current && parsed.value === (parseContact(current)?.value ?? current)) {
      setError(`That is already your ${field === 'phone' ? 'mobile number' : 'email'}.`);
      return;
    }
    void submit(parsed.value);
  }

  async function resend() {
    if (!target) return;
    const supabase = requireSupabase();
    const { error: resendError } =
      field === 'phone'
        ? await supabase.auth.resend({ type: 'phone_change', phone: target })
        : await supabase.auth.resend({ type: 'email_change', email: target });
    if (resendError) throw resendError;
    setSentAt(Date.now());
  }

  async function finish() {
    await refreshAccessToken();
    await loadMe().catch(() => null);
    await onDone();
  }

  if (step === 'reauth') {
    return (
      <ReauthPrompt
        me={me}
        idPrefix={`${idPrefix}-reauth`}
        onDone={async () => {
          setStep('input');
          const parsed = parseContact(value);
          if (parsed) await submit(parsed.value);
        }}
        onCancel={() => setStep('input')}
      />
    );
  }

  if (step === 'code' && target) {
    return (
      <OtpVerifyForm
        idPrefix={`${idPrefix}-otp`}
        contact={target}
        type={field === 'phone' ? 'phone_change' : 'email_change'}
        sentAt={sentAt}
        onResend={() => resend()}
        onVerified={() => finish()}
        onChangeContact={() => {
          setStep('input');
          setError(null);
        }}
        changeContactLabel={field === 'phone' ? 'Use a different number' : 'Use a different email'}
        submitLabel="Verify"
      />
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-sm" noValidate>
      <Input
        id={`${idPrefix}-input`}
        label={current ? `New ${label.toLowerCase()}` : label}
        type={field === 'email' ? 'email' : 'tel'}
        inputMode={field === 'email' ? 'email' : 'tel'}
        autoComplete={field === 'email' ? 'email' : 'tel'}
        placeholder={field === 'phone' ? '98765 43210' : 'you@example.com'}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        hint={field === 'phone' ? 'Indian mobile numbers (+91) only. We’ll text you a code.' : 'We’ll email you a code.'}
      />
      <AuthAlert message={error} />
      <div className="flex flex-wrap gap-gutter-sm">
        <Button type="submit" size="sm" loading={loading}>
          {submitLabel}
        </Button>
        {onCancel ? (
          <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}

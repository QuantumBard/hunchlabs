'use client';

/**
 * Re-authentication for `401 REAUTH_REQUIRED` (Plan 01 §4.2: sensitive changes need a sign-in in
 * the last 10 minutes). Sends a fresh one-time code to the account's verified phone or email
 * (`shouldCreateUser: false`) and refreshes the session when it is accepted.
 */
import { useState } from 'react';
import { usePathname } from 'next/navigation';
import { normaliseIndianMobile, type MeDto } from '@hunchlabs/contracts';
import { Button } from '@hunchlabs/ui';
import { AuthAlert } from '@/components/auth/auth-nav';
import { OtpVerifyForm } from '@/components/auth/otp-verify-form';
import { captchaOption, isTurnstileEnabled, TurnstileWidget } from '@/components/auth/turnstile-widget';
import { maskContact } from '@/lib/auth-flow';
import { describeAuthError } from '@/lib/session/auth-errors';
import { signInHref } from '@/lib/session/post-auth-router';
import { requireSupabase } from '@/lib/session/use-session';

export interface ReauthContact {
  channel: 'sms' | 'email';
  value: string;
}

/** Verified phone first, then verified email (never `user_metadata`). */
export function reauthContactFor(me: MeDto | null): ReauthContact | null {
  const user = me?.user;
  if (!user) return null;
  if (user.phoneVerified && user.phone) {
    const phone = normaliseIndianMobile(user.phone);
    if (phone) return { channel: 'sms', value: phone };
  }
  if (user.emailVerified && user.email) return { channel: 'email', value: user.email };
  return null;
}

export interface ReauthPromptProps {
  me: MeDto | null;
  onDone: () => void | Promise<void>;
  onCancel?: (() => void) | undefined;
  idPrefix?: string;
}

/** Send time for the resend cooldown (event handlers only; never called during render). */
function sentTimestamp(): number {
  return Date.now();
}

export function ReauthPrompt({ me, onDone, onCancel, idPrefix = 'reauth' }: ReauthPromptProps) {
  const pathname = usePathname();
  const contact = reauthContactFor(me);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);

  async function send(token: string | null) {
    if (!contact) return;
    const supabase = requireSupabase();
    const { error: otpError } =
      contact.channel === 'sms'
        ? await supabase.auth.signInWithOtp({
            phone: contact.value,
            options: { shouldCreateUser: false, channel: 'sms', ...captchaOption(token) },
          })
        : await supabase.auth.signInWithOtp({
            email: contact.value,
            options: { shouldCreateUser: false, ...captchaOption(token) },
          });
    if (otpError) throw otpError;
    setSentAt(sentTimestamp());
  }

  async function start() {
    if (isTurnstileEnabled() && !captchaToken) {
      setError('Complete the security check first.');
      return;
    }
    setSending(true);
    setError(null);
    try {
      await send(captchaToken);
    } catch (sendError) {
      setError(describeAuthError(sendError).message);
      setCaptchaReset((value) => value + 1);
    } finally {
      setSending(false);
    }
  }

  if (!contact) {
    return (
      <div className="flex flex-col gap-gutter-sm rounded-sm border border-slate bg-obsidian p-gutter-md">
        <p className="font-body text-body-md text-muted">
          For your security, sign out and sign in again, then retry within 10 minutes.
        </p>
        <form method="post" action="/auth/signout">
          <input type="hidden" name="scope" value="local" />
          <input type="hidden" name="next" value={signInHref({ redirect: pathname })} />
          <Button type="submit" variant="secondary" size="sm">
            Sign in again
          </Button>
        </form>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-gutter-sm rounded-sm border border-slate bg-obsidian p-gutter-md">
      <p className="font-body text-body-md text-cloud">Confirm it’s you</p>
      {sentAt === null ? (
        <>
          <p className="font-body text-body-md text-muted">
            For your security, we’ll send a one-time code to {maskContact(contact.value)}.
          </p>
          <TurnstileWidget onToken={setCaptchaToken} action="reauth" resetSignal={captchaReset} />
          <AuthAlert message={error} />
          <div className="flex flex-wrap gap-gutter-sm">
            <Button size="sm" loading={sending} onClick={() => void start()}>
              Send code
            </Button>
            {onCancel ? (
              <Button size="sm" variant="ghost" onClick={onCancel}>
                Cancel
              </Button>
            ) : null}
          </div>
        </>
      ) : (
        <OtpVerifyForm
          idPrefix={idPrefix}
          contact={contact.value}
          type={contact.channel === 'sms' ? 'sms' : 'email'}
          sentAt={sentAt}
          onResend={(token) => send(token)}
          onVerified={() => onDone()}
          submitLabel="Confirm"
        />
      )}
    </div>
  );
}

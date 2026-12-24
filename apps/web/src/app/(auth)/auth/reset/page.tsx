'use client';

import type { FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, Card } from '@hunchlabs/ui';
import { AuthAlert } from '@/components/auth/auth-nav';
import { AuthCardFallback } from '@/components/auth/auth-card-fallback';
import { OtpVerifyForm } from '@/components/auth/otp-verify-form';
import { PasswordField } from '@/components/auth/password-field';
import { captchaOption } from '@/components/auth/turnstile-widget';
import { clearPendingVerification, markCodeResent } from '@/lib/auth-flow';
import { describeAuthError, PASSWORD_HINT, passwordProblem } from '@/lib/session/auth-errors';
import { useIsClient, usePendingVerification } from '@/lib/session/use-pending-verification';
import { requireSupabase, signOut, useSession } from '@/lib/session/use-session';

type Stage = 'code' | 'password' | 'done';

/** Password reset (Plan 01 §4.3): recovery code → new password → other devices signed out. */
export default function ResetPage() {
  const router = useRouter();
  const isClient = useIsClient();
  const session = useSession();
  const pending = usePendingVerification();
  const [stage, setStage] = useState<Stage>('code');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!isClient || session.status === 'loading') return <AuthCardFallback />;

  const recovery = pending?.flow === 'recover' ? pending : null;
  const effectiveStage: Stage =
    stage === 'code' && !recovery && session.status === 'authenticated' ? 'password' : stage;

  async function handleResend(captchaToken: string | null) {
    if (!recovery) return;
    const supabase = requireSupabase();
    const { error: resendError } = await supabase.auth.resetPasswordForEmail(recovery.contact, {
      redirectTo: `${window.location.origin}/auth/callback?next=%2Faccount%2Fsecurity`,
      ...captchaOption(captchaToken),
    });
    if (resendError) throw resendError;
    markCodeResent();
  }

  async function handlePassword(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const problem = passwordProblem(password);
    if (problem) {
      setError(problem);
      return;
    }
    if (password !== confirm) {
      setError('The two passwords don’t match.');
      return;
    }
    setSaving(true);
    try {
      const supabase = requireSupabase();
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      await signOut('others').catch(() => undefined);
      clearPendingVerification();
      setStage('done');
    } catch (updateError) {
      setError(describeAuthError(updateError).message);
    } finally {
      setSaving(false);
    }
  }

  if (effectiveStage === 'code' && !recovery) {
    return (
      <Card variant="elevated" redEdge className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md">
        <h1 className="font-headline text-headline-md text-cloud">Reset your password</h1>
        <p className="font-body text-body-md text-muted">
          Ask for a reset code first. Codes expire after a few minutes.
        </p>
        <Link href="/auth/recover" className="self-start font-label text-label-sm text-accent-red hover:text-cloud">
          Get a reset code
        </Link>
      </Card>
    );
  }

  return (
    <Card variant="elevated" redEdge className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md">
      <h1 className="font-headline text-headline-md text-cloud">
        {effectiveStage === 'done' ? 'Password updated' : 'Reset your password'}
      </h1>

      {effectiveStage === 'code' && recovery ? (
        <OtpVerifyForm
          idPrefix="reset"
          contact={recovery.contact}
          type="recovery"
          sentAt={recovery.sentAt}
          onResend={handleResend}
          onVerified={() => setStage('password')}
          onChangeContact={() => router.push('/auth/recover')}
          changeContactLabel="Use a different email"
          submitLabel="Continue"
        />
      ) : null}

      {effectiveStage === 'password' ? (
        <form onSubmit={handlePassword} className="flex flex-col gap-gutter-md" noValidate>
          <PasswordField
            id="reset-password"
            label="New password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            hint={PASSWORD_HINT}
          />
          <PasswordField
            id="reset-confirm"
            label="Confirm new password"
            value={confirm}
            onChange={setConfirm}
            autoComplete="new-password"
          />
          <AuthAlert message={error} />
          <Button type="submit" loading={saving} className="w-full">
            Save new password
          </Button>
        </form>
      ) : null}

      {effectiveStage === 'done' ? (
        <>
          <p className="font-body text-body-md text-muted">
            Your new password is saved and other devices have been signed out.
          </p>
          <Button onClick={() => router.replace('/auth/continue')} className="w-full">
            Continue
          </Button>
        </>
      ) : null}
    </Card>
  );
}

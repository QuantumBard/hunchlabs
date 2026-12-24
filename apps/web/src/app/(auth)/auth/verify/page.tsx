'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Card } from '@hunchlabs/ui';
import { AuthCardFallback } from '@/components/auth/auth-card-fallback';
import { AuthStepIndicator } from '@/components/auth/auth-nav';
import { OtpVerifyForm } from '@/components/auth/otp-verify-form';
import { captchaOption } from '@/components/auth/turnstile-widget';
import {
  clearPendingVerification,
  markCodeResent,
  verifyTypeFor,
  type PendingVerification,
} from '@/lib/auth-flow';
import { ApiError } from '@/lib/session/api';
import { bootstrapAccount, needsBootstrap } from '@/lib/session/bootstrap';
import { continueHref, withQuery } from '@/lib/session/post-auth-router';
import { loadMe, primeMe } from '@/lib/session/use-me';
import { useIsClient, usePendingVerification } from '@/lib/session/use-pending-verification';
import { getAccessToken, requireSupabase } from '@/lib/session/use-session';

function backHref(pending: PendingVerification): string {
  return withQuery(pending.flow === 'signup' ? '/auth/signup' : '/auth/signin', {
    redirect: pending.redirect,
    intent: pending.intent?.toLowerCase(),
  });
}

function VerifyContent() {
  const router = useRouter();
  const isClient = useIsClient();
  const pending = usePendingVerification();

  if (!isClient) return <AuthCardFallback />;

  if (!pending || (pending.flow !== 'signin' && pending.flow !== 'signup')) {
    return (
      <Card variant="elevated" redEdge className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md">
        <h1 className="font-headline text-headline-md text-cloud">Start again</h1>
        <p className="font-body text-body-md text-muted">
          {pending?.flow === 'recover'
            ? 'Finish resetting your password on the reset page.'
            : 'We couldn’t find a code request in this browser tab. Codes expire after a few minutes, so ask for a new one.'}
        </p>
        <Link
          href={pending?.flow === 'recover' ? '/auth/reset' : '/auth/signin'}
          className="self-start font-label text-label-sm text-accent-red hover:text-cloud"
        >
          {pending?.flow === 'recover' ? 'Go to password reset' : 'Back to sign in'}
        </Link>
      </Card>
    );
  }

  const current = pending;

  async function handleResend(captchaToken: string | null) {
    const supabase = requireSupabase();
    const { error } =
      current.channel === 'sms'
        ? await supabase.auth.signInWithOtp({
            phone: current.contact,
            options: { shouldCreateUser: true, channel: 'sms', ...captchaOption(captchaToken) },
          })
        : await supabase.auth.signInWithOtp({
            email: current.contact,
            options: { shouldCreateUser: true, ...captchaOption(captchaToken) },
          });
    if (error) throw error;
    markCodeResent();
  }

  async function handleVerified() {
    const token = await getAccessToken();
    if (!token) throw new ApiError({ status: 401, code: 'AUTH_REQUIRED', message: 'Sign in to continue.' });
    if (current.consent) {
      const me = await loadMe();
      if (needsBootstrap(me)) {
        const fresh = await bootstrapAccount(token, me, current.consent, {
          surface: 'signup_form',
          primaryIntent: current.intent ?? null,
        });
        primeMe(fresh);
      }
    }
    const next = continueHref({ redirect: current.redirect ?? null, intent: current.intent ?? null });
    clearPendingVerification();
    router.replace(next);
  }

  return (
    <Card variant="elevated" redEdge className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md">
      <div className="flex flex-col gap-gutter-xs">
        <h1 className="font-headline text-headline-md text-cloud">
          {current.channel === 'sms' ? 'Check your messages' : 'Check your email'}
        </h1>
        <p className="font-body text-body-md text-muted">
          Codes expire after a few minutes. HunchLabs will never ask you to share this code.
        </p>
      </div>

      <AuthStepIndicator step={2} />

      <OtpVerifyForm
        idPrefix="verify"
        contact={current.contact}
        type={verifyTypeFor(current.flow, current.channel)}
        sentAt={current.sentAt}
        onResend={handleResend}
        onVerified={handleVerified}
        onChangeContact={() => router.push(backHref(current))}
      />

      {current.channel === 'sms' ? (
        <p className="font-body text-body-sm text-muted border-t border-slate pt-gutter-sm">
          Not getting the SMS?{' '}
          <Link href={backHref(current)} className="text-accent-red hover:text-cloud font-label">
            Use your email instead
          </Link>
        </p>
      ) : (
        <p className="font-body text-body-sm text-muted border-t border-slate pt-gutter-sm">
          Can’t find it? Check your spam or promotions folder.
        </p>
      )}
    </Card>
  );
}

export default function VerifyPage() {
  return (
    <Suspense fallback={<AuthCardFallback />}>
      <VerifyContent />
    </Suspense>
  );
}

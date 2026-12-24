import { StatePanel } from '@hunchlabs/ui';
import { redirect } from 'next/navigation';

import { AuthShell } from '@/components/auth-shell';
import { loadGate } from '@/lib/auth/session';
import { gateRedirect, safeNextPath } from '@/lib/auth/staff-gate';
import { devEmailSignInAllowed, serverEnv } from '@/lib/env';
import { SupabaseNotConfiguredError } from '@/lib/supabase/server';

import { SignInForm } from './sign-in-form';

export const dynamic = 'force-dynamic';

const REASONS: Record<string, string> = {
  idle: 'You were signed out after 60 minutes without activity.',
  expired: 'Staff sessions last 12 hours. Sign in again to continue.',
  'signed-out': 'You are signed out.',
};
const ERRORS: Record<string, string> = {
  callback: 'Google sign-in did not complete. Try again.',
  google: 'Google sign-in is not available right now.',
};

export default async function SignInPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const next = safeNextPath(params['next']);
  try {
    const { result } = await loadGate();
    if (result.kind === 'ok') redirect(next);
    if (result.kind !== 'signed-out') redirect(gateRedirect(result, next));
  } catch (error) {
    if (error instanceof SupabaseNotConfiguredError) {
      return (
        <AuthShell title="Admin console">
          <StatePanel kind="maintenance" title="Sign-in is not configured" description={error.message} />
        </AuthShell>
      );
    }
    throw error;
  }
  const notice = (params['error'] && ERRORS[params['error']]) || (params['reason'] && REASONS[params['reason']]) || null;
  return (
    <AuthShell title="Staff sign-in" description="HunchLabs internal admin console. Staff accounts only.">
      {notice ? (
        <p role="status" className="rounded-md border border-slate bg-obsidian p-gutter-sm text-body-md text-cloud">
          {notice}
        </p>
      ) : null}
      <SignInForm next={next} workspaceDomain={serverEnv().workspaceDomain} devEmailSignIn={devEmailSignInAllowed()} />
    </AuthShell>
  );
}

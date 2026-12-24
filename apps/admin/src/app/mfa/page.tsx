import { redirect } from 'next/navigation';

import { AuthShell, SignOutButton } from '@/components/auth-shell';
import { loadGate } from '@/lib/auth/session';
import { gateRedirect, safeNextPath } from '@/lib/auth/staff-gate';

import { MfaForm } from './mfa-form';

export const dynamic = 'force-dynamic';

/** Plan 01 §7.1: TOTP on every staff request; enrolment is forced on first sign-in. */
export default async function MfaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const next = safeNextPath((await searchParams)['next']);
  const { result } = await loadGate();
  if (result.kind === 'ok') redirect(next);
  if (result.kind !== 'mfa') redirect(gateRedirect(result, next));
  return (
    <AuthShell
      title={result.step === 'enrol' ? 'Set up your authenticator' : 'Enter your authenticator code'}
      description={
        result.step === 'enrol'
          ? 'Staff accounts need an authenticator app (TOTP) before any admin data loads. Scan the code, then enter the 6-digit code it shows.'
          : 'Confirm it is you with the 6-digit code from your authenticator app.'
      }
    >
      <MfaForm mode={result.step} next={next} />
      <SignOutButton />
    </AuthShell>
  );
}

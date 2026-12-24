import { redirect } from 'next/navigation';

import { AuthShell, SignOutButton } from '@/components/auth-shell';
import { loadGate } from '@/lib/auth/session';
import { gateRedirect, safeNextPath } from '@/lib/auth/staff-gate';

import { ActivateForm } from './activate-form';

export const dynamic = 'force-dynamic';

export default async function ActivatePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const next = safeNextPath((await searchParams)['next']);
  const { result, me } = await loadGate();
  if (result.kind === 'ok') redirect(next);
  if (result.kind !== 'activate' || !me) redirect(gateRedirect(result.kind === 'activate' ? { kind: 'api-unavailable' } : result, next));
  return (
    <AuthShell
      title={result.step === 'bootstrap' ? 'Activate staff access' : 'Updated notices'}
      description={
        result.step === 'bootstrap'
          ? `Signed in as ${me.auth.email ?? 'your staff account'}. Activate your HunchLabs account; a SUPER_ADMIN then grants your staff role.`
          : 'The Terms of Service or Privacy Notice changed. Accept the current versions to continue.'
      }
    >
      <ActivateForm step={result.step} next={next} versions={me.requiredConsents} />
      <SignOutButton />
    </AuthShell>
  );
}

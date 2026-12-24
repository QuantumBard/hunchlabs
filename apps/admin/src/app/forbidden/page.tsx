import Link from 'next/link';

import { AuthShell } from '@/components/auth-shell';

export const dynamic = 'force-dynamic';

/** Generic 403 (Plan 01 §7.3): the session has already been signed out. */
export default async function ForbiddenPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const reason = (await searchParams)['reason'];
  return (
    <AuthShell title="No access" description="This console is for HunchLabs staff only. You have been signed out.">
      {reason === 'no-role' ? (
        <p className="text-body-md text-muted">If you are HunchLabs staff, ask a SUPER_ADMIN to grant your platform role, then sign in again.</p>
      ) : null}
      {reason === 'sign-in-method' ? <p className="text-body-md text-muted">Staff sign in with their HunchLabs Google Workspace account.</p> : null}
      <Link href="/sign-in" className="font-label text-label-lg text-cloud underline underline-offset-4">
        Back to sign-in
      </Link>
    </AuthShell>
  );
}

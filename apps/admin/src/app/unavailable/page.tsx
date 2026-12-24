import Link from 'next/link';

import { AuthShell } from '@/components/auth-shell';
import { safeNextPath } from '@/lib/auth/staff-gate';

export const dynamic = 'force-dynamic';

export default async function UnavailablePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const next = safeNextPath((await searchParams)['next']);
  return (
    <AuthShell title="API unavailable" description="The admin console could not reach the HunchLabs API to check your staff role, so nothing was loaded.">
      <Link href={next} className="font-label text-label-lg text-cloud underline underline-offset-4">
        Try again
      </Link>
    </AuthShell>
  );
}

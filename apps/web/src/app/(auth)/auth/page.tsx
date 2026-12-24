import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { AuthCardFallback } from '@/components/auth/auth-card-fallback';
import { AuthHashEntry } from '@/components/auth/auth-hash-entry';

type SearchParams = Record<string, string | string[] | undefined>;

const MODE_ROUTE_MAP: Record<string, string> = {
  signin: '/auth/signin',
  signup: '/auth/signup',
  otp: '/auth/verify',
  verify: '/auth/verify',
  recover: '/auth/recover',
  reset: '/auth/reset',
  invite: '/auth/invite',
};

export default async function AuthPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const rawMode = Array.isArray(params.mode) ? params.mode[0] : params.mode;

  if (rawMode) {
    const target = MODE_ROUTE_MAP[rawMode] || '/auth/signin';
    const forward = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (key === 'mode' || value === undefined) continue;
      if (Array.isArray(value)) {
        value.forEach((v) => forward.append(key, v));
      } else {
        forward.set(key, value);
      }
    }

    const qs = forward.toString();
    redirect(qs ? `${target}?${qs}` : target);
  }

  return (
    <Suspense fallback={<AuthCardFallback />}>
      <AuthHashEntry />
    </Suspense>
  );
}

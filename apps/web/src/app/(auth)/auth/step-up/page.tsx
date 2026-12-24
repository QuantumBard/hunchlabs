'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Card } from '@hunchlabs/ui';
import { AuthCardFallback } from '@/components/auth/auth-card-fallback';
import { StepUpPanel } from '@/components/auth/step-up-dialog';
import { safeRedirectPath, signInHref } from '@/lib/session/post-auth-router';
import { useSession } from '@/lib/session/use-session';

/** Full-page step-up fallback: `/auth/step-up?redirect=…` (Plan 01 §7.2). */
function StepUpContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const session = useSession();
  const redirect = safeRedirectPath(searchParams.get('redirect')) ?? '/';

  if (session.status === 'loading') return <AuthCardFallback />;

  if (session.status === 'unauthenticated') {
    return (
      <Card variant="elevated" redEdge className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md">
        <h1 className="font-headline text-headline-md text-cloud">Sign in first</h1>
        <p className="font-body text-body-md text-muted">Sign in, then confirm with your authenticator app.</p>
        <Link
          href={signInHref({ redirect })}
          className="self-start font-label text-label-sm text-accent-red hover:text-cloud"
        >
          Sign in
        </Link>
      </Card>
    );
  }

  return (
    <Card variant="elevated" redEdge className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md">
      <div className="flex flex-col gap-gutter-xs">
        <h1 className="font-headline text-headline-md text-cloud">Confirm it’s you</h1>
        <p className="font-body text-body-md text-muted">
          Sensitive changes need a code from your authenticator app.
        </p>
      </div>
      <StepUpPanel
        returnTo={redirect}
        onVerified={() => router.replace(redirect)}
        onCancel={() => router.replace(redirect)}
      />
    </Card>
  );
}

export default function StepUpPage() {
  return (
    <Suspense fallback={<AuthCardFallback />}>
      <StepUpContent />
    </Suspense>
  );
}

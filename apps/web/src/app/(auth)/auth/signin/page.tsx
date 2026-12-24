import { Suspense } from 'react';
import type { Metadata } from 'next';
import { AuthCardFallback } from '@/components/auth/auth-card-fallback';
import { SignInView } from '@/components/auth/auth-forms';

export const metadata: Metadata = { title: 'Sign in', robots: { index: false } };

export default function SignInPage() {
  return (
    <Suspense fallback={<AuthCardFallback />}>
      <SignInView />
    </Suspense>
  );
}

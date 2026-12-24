import { Suspense } from 'react';
import type { Metadata } from 'next';
import { AuthCardFallback } from '@/components/auth/auth-card-fallback';
import { SignUpView } from '@/components/auth/auth-forms';

export const metadata: Metadata = { title: 'Create your account', robots: { index: false } };

export default function SignUpPage() {
  return (
    <Suspense fallback={<AuthCardFallback />}>
      <SignUpView />
    </Suspense>
  );
}

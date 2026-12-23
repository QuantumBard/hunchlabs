'use client';

import type { FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { Button, Card, Input } from '@hunchlabs/ui';
import { AuthAlert } from '@/components/auth/auth-nav';
import { useWorkspace } from '@/hooks/use-workspace';
import { isValidContact, savePendingVerification } from '@/lib/auth-flow';

export default function RecoverAccountPage() {
  const router = useRouter();
  const { notify } = useWorkspace();

  const [contact, setContact] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isValidContact(contact)) {
      setFormError('Enter your registered work email or +91 phone number.');
      return;
    }
    setFormError(null);
    setSent(true);
    savePendingVerification({
      name: '',
      contact: contact.trim(),
      flow: 'recover',
    });
    notify('Recovery code dispatched.');
  }

  return (
    <Card variant="elevated" redEdge className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-lg">
      <Link
        href="/auth/signin"
        className="self-start inline-flex items-center gap-1.5 font-label text-label-sm text-muted hover:text-cloud transition-colors"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        <span>Back to sign in</span>
      </Link>

      <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md" noValidate>
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-md text-cloud">Recover your account</h1>
          <p className="font-body text-body-md text-muted">
            Enter your registered work email or +91 mobile number to receive a recovery code.
          </p>
        </div>

        <Input
          id="rec-contact"
          label="Work email or phone"
          placeholder="you@company.com or +91 98765 43210"
          required
          autoComplete="username"
          value={contact}
          onChange={(e) => setContact(e.target.value)}
        />

        <AuthAlert message={formError} />

        {sent ? (
          <div className="rounded-sm bg-obsidian border border-success p-gutter-md flex flex-col gap-gutter-sm">
            <div className="flex items-center gap-gutter-xs font-label text-label-sm text-cloud">
              <CheckCircle2 className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
              <span>If an account matches, a recovery code has been sent.</span>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => router.push('/auth/verify')}
            >
              Enter recovery code
            </Button>
          </div>
        ) : null}

        <Button type="submit" className="w-full">
          {sent ? 'Resend recovery code' : 'Send recovery code'}
        </Button>
      </form>
    </Card>
  );
}

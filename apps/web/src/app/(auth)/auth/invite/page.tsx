'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ShieldCheck, Users } from 'lucide-react';
import { Badge, Button, Card } from '@hunchlabs/ui';
import { useWorkspace } from '@/hooks/use-workspace';

function InviteContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { signInDemo } = useWorkspace();

  const token = searchParams.get('token') ?? 'inv_demo_kora_9821';
  const orgName = searchParams.get('org') ?? 'Kora Foods Lab';
  const roleName = searchParams.get('role') ?? 'Batch Manager';
  const inviteeName = searchParams.get('name') ?? 'Meera Nair';
  const inviteeEmail = searchParams.get('email') ?? 'meera@korafoods.in';
  const isInvalid = token === 'invalid' || token.trim().length < 6;

  return (
    <Card variant="elevated" redEdge className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-lg">
      {isInvalid ? (
        <div className="flex flex-col gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <h1 className="font-headline text-headline-md text-cloud">
              Invitation link invalid or expired
            </h1>
            <p className="font-body text-body-md text-muted">
              Ask your workspace Owner or Admin to send a fresh team invitation from Team &amp;
              Settings.
            </p>
          </div>
          <Link
            href="/auth/signin"
            className="inline-flex items-center justify-center min-h-[44px] rounded-full bg-dark-primary text-dark-on-primary px-gutter-lg py-2.5 font-label text-label-lg hover:bg-signal-red transition-colors"
          >
            Go to sign in
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-sm">
            <Badge tone="primary" dot>
              Verified workspace invite
            </Badge>
            <Users className="w-4 h-4 text-accent-red" aria-hidden="true" />
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <h1 className="font-headline text-headline-md text-cloud">
              Accept workspace invitation
            </h1>
            <p className="font-body text-body-md text-muted">
              You were invited to join <strong className="text-cloud">{orgName}</strong> as a{' '}
              <strong className="text-accent-red">{roleName}</strong>.
            </p>
          </div>

          <div className="rounded-sm bg-obsidian border border-slate p-gutter-md flex flex-col gap-gutter-xs">
            <div className="flex items-center gap-gutter-xs font-label text-label-sm text-cloud">
              <ShieldCheck className="w-4 h-4 text-accent-red shrink-0" aria-hidden="true" />
              <span>Invited member: {inviteeEmail}</span>
            </div>
            <span className="font-label text-label-sm text-muted">
              Token: {token} · Tenant-scoped RBAC boundary
            </span>
          </div>

          <Button
            className="w-full"
            onClick={() => {
              signInDemo(inviteeName, inviteeEmail);
              router.push('/workspace');
            }}
          >
            Accept invitation &amp; open workspace
          </Button>

          <p className="text-center font-body text-body-md text-muted pt-gutter-xs border-t border-slate">
            Already have a different workspace?{' '}
            <Link href="/auth/signin" className="text-accent-red hover:text-cloud font-label">
              Sign in instead
            </Link>
          </p>
        </div>
      )}
    </Card>
  );
}

export default function InvitePage() {
  return (
    <Suspense
      fallback={
        <Card variant="elevated" redEdge className="p-gutter-lg md:p-gutter-xl">
          <div className="py-gutter-xl text-center font-body text-body-md text-muted">
            Loading invitation...
          </div>
        </Card>
      }
    >
      <InviteContent />
    </Suspense>
  );
}

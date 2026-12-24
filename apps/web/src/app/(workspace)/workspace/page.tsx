'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { Card, StatePanel } from '@hunchlabs/ui';
import { WorkspaceShell } from '@/components/workspace-shell';
import { signInHref, useMe } from '@/hooks/use-me';
import { describeApiError } from '@/lib/api/errors';

/** `/workspace`: opens the only workspace directly, lists several, or offers to create one. */
export default function WorkspaceIndexPage() {
  const router = useRouter();
  const { me, loading, error, reload } = useMe();
  const memberships = me?.memberships ?? [];
  const only = memberships.length === 1 ? memberships[0] : undefined;

  useEffect(() => {
    if (only) router.replace(`/workspace/${only.organisationSlug}`);
  }, [only, router]);

  return (
    <WorkspaceShell pageTitle="Your workspaces">
      {loading || only ? (
        <StatePanel kind="loading" title="Opening your workspace" description="" />
      ) : error ? (
        <StatePanel kind="error" title="We couldn't load your account" description={describeApiError(error)} actionLabel="Try again" onAction={() => void reload()} />
      ) : !me ? (
        <StatePanel
          kind="permission"
          title="Sign in to open your workspace"
          description="Makers manage products, batches and payouts here."
          actionLabel="Sign in"
          actionHref={signInHref('/workspace')}
        />
      ) : memberships.length === 0 ? (
        <Card className="flex flex-col items-start gap-gutter-md">
          <h2 className="font-headline text-headline-md text-cloud">Set up your maker workspace</h2>
          <p className="max-w-prose font-body text-body-md text-muted">
            Create a workspace for your brand to verify your business, list products and open your first pre-order batch.
          </p>
          <Link
            href="/workspace/new"
            className="inline-flex min-h-[44px] items-center gap-gutter-sm rounded-full bg-dark-primary px-gutter-lg font-label text-label-lg text-dark-on-primary hover:bg-signal-red"
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> Create a workspace
          </Link>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-gutter-md md:grid-cols-2">
          {memberships.map((membership) => (
            <Link key={membership.organisationId} href={`/workspace/${membership.organisationSlug}`}>
              <Card variant="interactive" className="flex flex-col gap-gutter-xs">
                <span className="font-title text-title-md text-cloud">{membership.organisationName}</span>
                <span className="font-label text-label-sm text-muted">
                  {membership.role.toLowerCase()} · /{membership.organisationSlug}
                </span>
              </Card>
            </Link>
          ))}
          <Link href="/workspace/new">
            <Card variant="interactive" className="flex items-center gap-gutter-sm">
              <Plus className="h-4 w-4 text-accent-red" aria-hidden="true" />
              <span className="font-label text-label-lg text-cloud">Create another workspace</span>
            </Card>
          </Link>
        </div>
      )}
    </WorkspaceShell>
  );
}

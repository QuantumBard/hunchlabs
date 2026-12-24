import Link from 'next/link';

import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { PageHeader } from '@/components/page-header';
import { QueueTable } from '@/components/queue-table';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import { sectionPermissions } from '@/lib/nav';
import { MODERATION_QUEUES } from '@/lib/queues';

export const dynamic = 'force-dynamic';

/** All moderation queues in one place (replaces the research-era moderation mock). */
export default async function ModerationPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { staff, accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/moderation') });
  if (!allowed) return <NoAccess section="moderation" />;
  const requested = (await searchParams)['queue'];
  const current = MODERATION_QUEUES.find((entry) => entry.queue === requested) ?? MODERATION_QUEUES[0];
  const client = createAdminClient(accessToken);
  const queue = await load(`GET /v1/admin/queues/${current.queue}`, () => client.api.admin.queue(current.queue, { limit: 50 }));
  return (
    <>
      <PageHeader title="Moderation queues" description="Seller KYB, listings, batch terms and media, oldest SLA first. Open an item to review and decide." />
      <nav aria-label="Queues" className="flex flex-wrap gap-gutter-sm">
        {MODERATION_QUEUES.map((entry) => (
          <Link
            key={entry.queue}
            href={`/moderation?queue=${entry.queue}`}
            aria-current={entry.queue === current.queue ? 'page' : undefined}
            className={entry.queue === current.queue ? 'rounded-md bg-slate px-gutter-md py-gutter-xs text-cloud' : 'rounded-md border border-slate px-gutter-md py-gutter-xs text-muted hover:text-cloud'}
          >
            {entry.label}
          </Link>
        ))}
      </nav>
      {queue.ok ? (
        <QueueTable items={queue.data.items} hrefFor={(item) => current.caseHref(item.id)} now={new Date()} viewerId={staff.userId} />
      ) : (
        <EndpointState error={queue.error} subject="this queue" />
      )}
    </>
  );
}

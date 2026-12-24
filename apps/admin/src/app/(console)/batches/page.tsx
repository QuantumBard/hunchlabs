import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { PageHeader } from '@/components/page-header';
import { QueueTable } from '@/components/queue-table';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import { sectionPermissions } from '@/lib/nav';

export const dynamic = 'force-dynamic';

export default async function BatchQueuePage() {
  const { staff, accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/batches') });
  if (!allowed) return <NoAccess section="batch terms review" />;
  const client = createAdminClient(accessToken);
  const queue = await load('GET /v1/admin/queues/batch-terms', () => client.api.admin.queue('batch-terms', { limit: 50 }));
  return (
    <>
      <PageHeader title="Batch terms" description="Batch goal maths, MOQ evidence, timeline, zones and tier caps, against the published version." />
      {queue.ok ? <QueueTable items={queue.data.items} hrefFor={(item) => `/batches/${item.id}`} now={new Date()} viewerId={staff.userId} /> : <EndpointState error={queue.error} subject="the batch terms queue" />}
    </>
  );
}

import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { PageHeader } from '@/components/page-header';
import { QueueTable } from '@/components/queue-table';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import { sectionPermissions } from '@/lib/nav';

export const dynamic = 'force-dynamic';

export default async function ListingQueuePage() {
  const { staff, accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/listings') });
  if (!allowed) return <NoAccess section="listing review" />;
  const client = createAdminClient(accessToken);
  const queue = await load('GET /v1/admin/queues/products', () => client.api.admin.queue('products', { limit: 50 }));
  return (
    <>
      <PageHeader title="Listings" description="Compliance fields against label images, claims and prohibited terms. Review SLA is 1 business day." />
      {queue.ok ? <QueueTable items={queue.data.items} hrefFor={(item) => `/listings/${item.id}`} now={new Date()} viewerId={staff.userId} /> : <EndpointState error={queue.error} subject="the listing queue" />}
    </>
  );
}

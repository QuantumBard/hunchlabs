import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { PageHeader } from '@/components/page-header';
import { QueueTable } from '@/components/queue-table';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import { sectionPermissions } from '@/lib/nav';

export const dynamic = 'force-dynamic';

export default async function KybQueuePage() {
  const { staff, accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/kyb') });
  if (!allowed) return <NoAccess section="seller KYB" />;
  const client = createAdminClient(accessToken);
  const queue = await load('GET /v1/admin/queues/seller-kyb', () => client.api.admin.queue('seller-kyb', { limit: 50 }));
  return (
    <>
      <PageHeader title="Seller KYB" description="Verify the business before it can publish: KYC results, documents, licences. Review SLA is 2 business days." />
      {queue.ok ? <QueueTable items={queue.data.items} hrefFor={(item) => `/kyb/${item.id}`} now={new Date()} viewerId={staff.userId} /> : <EndpointState error={queue.error} subject="the KYB queue" />}
    </>
  );
}

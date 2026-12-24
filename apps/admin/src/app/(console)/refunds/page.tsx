import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { PageHeader } from '@/components/page-header';
import { QueueTable } from '@/components/queue-table';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import { sectionPermissions } from '@/lib/nav';

export const dynamic = 'force-dynamic';

export default async function RefundQueuePage() {
  const { staff, accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/refunds') });
  if (!allowed) return <NoAccess section="refunds" />;
  const client = createAdminClient(accessToken);
  const queue = await load('GET /v1/admin/queues/refund-failures', () => client.api.admin.queue('refund-failures', { limit: 50 }));
  return (
    <>
      <PageHeader title="Refunds: manual queue" description="Refunds the payment provider could not complete. Retry, or record a manual bank refund." />
      {queue.ok ? (
        <QueueTable items={queue.data.items} hrefFor={(item) => `/refunds/${item.subjectId}`} now={new Date()} viewerId={staff.userId} empty="No failed refunds." />
      ) : (
        <EndpointState error={queue.error} subject="the refund queue" />
      )}
    </>
  );
}

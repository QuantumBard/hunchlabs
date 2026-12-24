import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { PageHeader } from '@/components/page-header';
import { QueueTable } from '@/components/queue-table';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import { sectionPermissions } from '@/lib/nav';

export const dynamic = 'force-dynamic';

export default async function PayoutQueuePage() {
  const { staff, accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/payouts') });
  if (!allowed) return <NoAccess section="payout approvals" />;
  const client = createAdminClient(accessToken);
  const queue = await load('GET /v1/admin/queues/payout-approvals', () => client.api.admin.queue('payout-approvals', { limit: 50 }));
  return (
    <>
      <PageHeader title="Payout approvals" description="Maker-checker: the approver must be a different FINANCE member from the requester. Step-up required." />
      {queue.ok ? (
        <QueueTable items={queue.data.items} hrefFor={(item) => `/payouts/${item.subjectId}`} now={new Date()} viewerId={staff.userId} empty="No payouts waiting for approval." />
      ) : (
        <EndpointState error={queue.error} subject="the payout queue" />
      )}
    </>
  );
}

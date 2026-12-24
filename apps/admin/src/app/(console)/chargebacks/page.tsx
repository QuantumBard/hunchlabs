import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { PageHeader } from '@/components/page-header';
import { QueueTable } from '@/components/queue-table';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import { sectionPermissions } from '@/lib/nav';

export const dynamic = 'force-dynamic';

export default async function ChargebackQueuePage() {
  const { staff, accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/chargebacks') });
  if (!allowed) return <NoAccess section="chargebacks" />;
  const client = createAdminClient(accessToken);
  const queue = await load('GET /v1/admin/queues/chargebacks', () => client.api.admin.queue('chargebacks', { limit: 50 }));
  return (
    <>
      <PageHeader title="Chargebacks" description="Provider deadlines are short (T+3 business days). Respond-by timers turn amber at 80 %." />
      {queue.ok ? (
        <QueueTable items={queue.data.items} hrefFor={(item) => `/chargebacks/${item.subjectId}`} now={new Date()} viewerId={staff.userId} empty="No open chargebacks." />
      ) : (
        <EndpointState error={queue.error} subject="the chargeback queue" />
      )}
    </>
  );
}

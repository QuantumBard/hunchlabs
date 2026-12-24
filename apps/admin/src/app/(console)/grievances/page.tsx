import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { PageHeader } from '@/components/page-header';
import { QueueTable } from '@/components/queue-table';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import { sectionPermissions } from '@/lib/nav';

export const dynamic = 'force-dynamic';

export default async function GrievanceQueuePage() {
  const { staff, accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/grievances') });
  if (!allowed) return <NoAccess section="grievances" />;
  const client = createAdminClient(accessToken);
  const queue = await load('GET /v1/admin/queues/grievances', () => client.api.admin.queue('grievances', { limit: 50 }));
  return (
    <>
      <PageHeader title="Grievances" description="Consumer Protection (E-Commerce) Rules: acknowledge within 48 hours, resolve within one month. Timers turn amber at 80 %." />
      {queue.ok ? (
        <QueueTable items={queue.data.items} hrefFor={(item) => `/grievances/${item.subjectId}`} now={new Date()} viewerId={staff.userId} empty="No open grievances." />
      ) : (
        <EndpointState error={queue.error} subject="the grievance queue" />
      )}
    </>
  );
}

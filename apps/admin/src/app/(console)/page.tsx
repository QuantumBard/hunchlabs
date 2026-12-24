import { PLATFORM_PERMISSIONS } from '@hunchlabs/auth';
import { Badge, Card } from '@hunchlabs/ui';
import Link from 'next/link';

import { PageHeader } from '@/components/page-header';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import { visibleQueues } from '@/lib/queues';

export const dynamic = 'force-dynamic';

export default async function OverviewPage() {
  const { staff, accessToken } = await requireStaff();
  const client = createAdminClient(accessToken);
  const now = new Date().getTime();
  const queues = await Promise.all(
    visibleQueues(staff.permissions).map(async (entry) => ({
      entry,
      result: await load(`GET /v1/admin/queues/${entry.queue}`, () => client.api.admin.queue(entry.queue, { limit: 50 })),
    })),
  );
  const approvals = await Promise.all([
    staff.permissions.includes(PLATFORM_PERMISSIONS.STAFF_MANAGE)
      ? load('GET /v1/admin/staff/grant-requests', () => client.identity.grantRequests({ status: 'PENDING', limit: 50 })).then((result) => ({ label: 'SUPER_ADMIN grants', href: '/staff', result }))
      : null,
    staff.permissions.includes(PLATFORM_PERMISSIONS.USER_RECOVER)
      ? load('GET /v1/admin/recovery-requests', () => client.identity.recoveryRequests({ status: 'PENDING', limit: 50 })).then((result) => ({ label: 'Recovery requests', href: '/recovery', result }))
      : null,
  ]);

  return (
    <>
      <PageHeader title="Overview" description="Work waiting for your platform role. Every decision needs a reason and is recorded in the audit trail." />
      <div className="grid grid-cols-1 gap-gutter-md md:grid-cols-2 xl:grid-cols-3">
        {queues.map(({ entry, result }) => {
          const overdue = result.ok ? result.data.items.filter((item) => item.slaDueAt && Date.parse(item.slaDueAt) < now).length : 0;
          return (
            <Link key={entry.queue} href={entry.href}>
              <Card variant="interactive" className="flex h-full flex-col gap-gutter-sm">
                <span className="font-label text-label-sm text-muted">{entry.label}</span>
                {result.ok ? (
                  <>
                    <span className="font-headline text-headline-md text-cloud">
                      {result.data.items.length}
                      {result.data.page.hasMore ? '+' : ''}
                    </span>
                    {overdue > 0 ? <Badge tone="error">{overdue} past SLA</Badge> : <Badge tone="success">Within SLA</Badge>}
                  </>
                ) : (
                  <Badge tone="warning">{result.error.kind === 'missing-endpoint' ? 'Endpoint not available' : result.error.message}</Badge>
                )}
              </Card>
            </Link>
          );
        })}
        {approvals.flatMap((approval) =>
          approval
            ? [
                <Link key={approval.label} href={approval.href}>
                  <Card variant="interactive" className="flex h-full flex-col gap-gutter-sm">
                    <span className="font-label text-label-sm text-muted">{approval.label} awaiting a second approver</span>
                    {approval.result.ok ? (
                      <span className="font-headline text-headline-md text-cloud">{approval.result.data.items.length}</span>
                    ) : (
                      <Badge tone="warning">{approval.result.error.message}</Badge>
                    )}
                  </Card>
                </Link>,
              ]
            : [],
        )}
      </div>
    </>
  );
}

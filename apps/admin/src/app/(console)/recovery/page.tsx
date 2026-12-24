import Link from 'next/link';

import { ApprovalCard } from '@/components/approval-card';
import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { PageHeader } from '@/components/page-header';
import { runAdminAction } from '@/lib/actions/admin-action';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import { sectionPermissions } from '@/lib/nav';

export const dynamic = 'force-dynamic';

const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED'] as const;

/** Contact replacements and authenticator resets: SUPPORT requests, a different SUPER_ADMIN approves. */
export default async function RecoveryPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { staff, accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/recovery') });
  if (!allowed) return <NoAccess section="recovery requests" />;
  const requested = (await searchParams)['status'];
  const status = STATUSES.find((value) => value === requested) ?? 'PENDING';
  const client = createAdminClient(accessToken);
  const requests = await load('GET /v1/admin/recovery-requests', () => client.identity.recoveryRequests({ status, limit: 50 }));
  return (
    <>
      <PageHeader title="Recovery requests" description="Open a request from the user's page. Requests expire after 48 hours." />
      <nav aria-label="Status" className="flex flex-wrap gap-gutter-sm">
        {STATUSES.map((value) => (
          <Link key={value} href={`/recovery?status=${value}`} aria-current={value === status ? 'page' : undefined} className={value === status ? 'rounded-md bg-slate px-gutter-md py-gutter-xs text-cloud' : 'rounded-md border border-slate px-gutter-md py-gutter-xs text-muted hover:text-cloud'}>
            {value.charAt(0) + value.slice(1).toLowerCase()}
          </Link>
        ))}
      </nav>
      {requests.ok ? (
        requests.data.items.length === 0 ? (
          <p className="text-body-md text-muted">No {status.toLowerCase()} requests.</p>
        ) : (
          requests.data.items.map((request) => (
            <ApprovalCard key={request.id} request={request} viewer={staff} action={runAdminAction} approveRoute="recovery.approve" rejectRoute="recovery.reject" revalidate="/recovery" />
          ))
        )
      ) : (
        <EndpointState error={requests.error} subject="recovery requests" />
      )}
    </>
  );
}

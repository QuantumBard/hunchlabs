import { PLATFORM_ROLES } from '@hunchlabs/contracts';
import { Badge } from '@hunchlabs/ui';

import { ApprovalCard } from '@/components/approval-card';
import { DecisionForm } from '@/components/decision-form';
import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { PageHeader, Section } from '@/components/page-header';
import { runAdminAction } from '@/lib/actions/admin-action';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import { formatDateTime } from '@/lib/format';
import { sectionPermissions } from '@/lib/nav';

export const dynamic = 'force-dynamic';

/** Plan 01 §5.4: SUPER_ADMIN grants need a second SUPER_ADMIN; nobody grants or revokes their own roles. */
export default async function StaffPage() {
  const { staff, accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/staff') });
  if (!allowed) return <NoAccess section="staff management" />;
  const client = createAdminClient(accessToken);
  const [members, requests] = await Promise.all([
    load('GET /v1/admin/staff', () => client.identity.staff()),
    load('GET /v1/admin/staff/grant-requests', () => client.identity.grantRequests({ status: 'PENDING', limit: 50 })),
  ]);
  return (
    <>
      <PageHeader title="Staff & roles" description="Roles only go to accounts on the staff Google Workspace domain. Every change needs a reason and step-up." />
      <div className="grid grid-cols-1 gap-gutter-lg xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="flex flex-col gap-gutter-lg">
          <Section title="Pending SUPER_ADMIN grants" description="A different SUPER_ADMIN must approve. The requester can withdraw.">
            {requests.ok ? (
              requests.data.items.length === 0 ? (
                <p className="text-body-md text-muted">None pending.</p>
              ) : (
                requests.data.items.map((request) => (
                  <ApprovalCard key={request.id} request={request} viewer={staff} action={runAdminAction} approveRoute="staff.approveGrant" rejectRoute="staff.rejectGrant" revalidate="/staff" />
                ))
              )
            ) : (
              <EndpointState error={requests.error} subject="grant requests" />
            )}
          </Section>
          <Section title="Staff">
            {members.ok ? (
              <ul className="flex flex-col gap-gutter-md">
                {members.data.map((member) => (
                  <li key={member.userId} className="flex flex-col gap-gutter-sm rounded-md border border-slate p-gutter-md">
                    <div className="flex flex-wrap items-center gap-gutter-sm">
                      <span className="text-body-md text-cloud">{member.email ?? member.nameMasked ?? member.userId}</span>
                      {member.roles.map((assignment) => (
                        <Badge key={assignment.id} tone={assignment.role === 'SUPER_ADMIN' ? 'primary' : 'neutral'}>
                          {assignment.role}
                        </Badge>
                      ))}
                      {!member.onStaffDomain ? <Badge tone="error">Off staff domain: roles ignored</Badge> : null}
                      <span className="font-label text-label-sm text-muted">last seen {formatDateTime(member.lastSeenAt)}</span>
                    </div>
                    {member.roles.map(({ id, role, grantedAt, grantedByLabel }) => (
                      <details key={id}>
                        <summary className="cursor-pointer font-label text-label-sm text-muted">
                          {role}: granted {formatDateTime(grantedAt)} by {grantedByLabel}. Revoke…
                        </summary>
                        <DecisionForm
                          action={runAdminAction}
                          spec={{
                            id: `${member.userId}-${role}-revoke`,
                            title: `Revoke ${role}`,
                            route: 'staff.revoke',
                            params: { userId: member.userId, role },
                            submitLabel: `Revoke ${role}`,
                            tone: 'destructive',
                            reasonField: 'reason',
                            reasonMax: 300,
                            disabledReason: member.userId === staff.userId ? 'You cannot revoke your own role.' : null,
                            revalidate: '/staff',
                          }}
                        />
                      </details>
                    ))}
                  </li>
                ))}
              </ul>
            ) : (
              <EndpointState error={members.error} subject="staff" />
            )}
          </Section>
        </div>
        <DecisionForm
          action={runAdminAction}
          spec={{
            id: 'grant',
            title: 'Grant a platform role',
            description: 'The person signs in once (and activates) before a role can be granted. SUPER_ADMIN grants wait for a second SUPER_ADMIN.',
            route: 'staff.grant',
            params: {},
            submitLabel: 'Grant role',
            reasonField: 'reason',
            reasonMax: 300,
            fields: [
              { name: 'email', label: 'Staff e-mail', kind: 'email', required: true },
              { name: 'role', label: 'Role', kind: 'select', required: true, options: PLATFORM_ROLES.map((role) => ({ value: role, label: role })) },
            ],
            revalidate: '/staff',
          }}
        />
      </div>
    </>
  );
}

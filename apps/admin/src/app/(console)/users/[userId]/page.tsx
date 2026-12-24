import { PLATFORM_PERMISSIONS } from '@hunchlabs/auth';
import { Badge } from '@hunchlabs/ui';

import { AuditEntries } from '@/components/audit-trail';
import { DecisionForm } from '@/components/decision-form';
import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { KeyValueList, PageHeader, Section } from '@/components/page-header';
import { runAdminAction } from '@/lib/actions/admin-action';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import type { DecisionSpec } from '@/lib/decisions/rules';
import { mfaResetRequestSpec, recoveryRequestSpec } from '@/lib/decisions/specs';
import { formatDateTime, label } from '@/lib/format';
import { sectionPermissions } from '@/lib/nav';

export const dynamic = 'force-dynamic';

export default async function UserPage({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  const { staff, accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/users') });
  if (!allowed) return <NoAccess section="users" />;
  const client = createAdminClient(accessToken);
  const user = await load('GET /v1/admin/users/:userId', () => client.identity.user(userId));
  if (!user.ok) {
    return (
      <>
        <PageHeader title="User" description={userId} />
        <EndpointState error={user.error} subject="this user" />
      </>
    );
  }
  const data = user.data;
  const has = (permission: string) => staff.permissions.includes(permission as never);
  const self = userId === staff.userId;
  const isStaffTarget = data.platformRoles.length > 0;
  const revalidate = `/users/${userId}`;
  const forms: DecisionSpec[] = [];
  if (has(PLATFORM_PERMISSIONS.USER_PII_REVEAL)) {
    forms.push({
      id: 'reveal',
      title: 'Reveal contact details',
      description: 'Shows the unmasked name, e-mail and mobile once. Your reason is audited.',
      route: 'user.revealPii',
      params: { userId },
      submitLabel: 'Reveal',
      reasonField: 'reason',
      revalidate,
    });
  }
  if (has(PLATFORM_PERMISSIONS.USER_SUSPEND)) {
    forms.push(
      data.status === 'SUSPENDED'
        ? { id: 'reactivate', title: 'Reactivate account', route: 'user.reactivate', params: { userId }, submitLabel: 'Reactivate', reasonField: 'reason', reasonMax: 200, disabledReason: self ? 'You cannot change your own account.' : null, revalidate }
        : {
            id: 'suspend',
            title: 'Suspend account',
            description: 'Blocks sign-in and every API call at once.',
            route: 'user.suspend',
            params: { userId },
            submitLabel: 'Suspend',
            tone: 'destructive',
            reasonField: 'reason',
            reasonMax: 200,
            disabledReason: self ? 'You cannot suspend your own account.' : data.status !== 'ACTIVE' ? `The account is ${label(data.status).toLowerCase()}.` : null,
            revalidate,
          },
    );
  }
  if (has(PLATFORM_PERMISSIONS.USER_RECOVER) && !isStaffTarget) {
    forms.push(recoveryRequestSpec(userId, self));
  }
  if (has(PLATFORM_PERMISSIONS.USER_RECOVER) && (!isStaffTarget || has(PLATFORM_PERMISSIONS.STAFF_MANAGE))) {
    forms.push(mfaResetRequestSpec(userId, isStaffTarget, self));
  }

  return (
    <>
      <PageHeader title={data.nameMasked ?? `User ${userId.slice(0, 8)}`} description={userId} />
      <div className="grid grid-cols-1 gap-gutter-lg xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="flex flex-col gap-gutter-lg">
          <Section title="Account">
            <KeyValueList
              items={[
                ['Status', <Badge key="status" tone={data.status === 'ACTIVE' ? 'success' : 'warning'}>{label(data.status)}</Badge>],
                ['E-mail', `${data.emailMasked ?? '—'}${data.emailVerified ? ' · verified' : ''}`],
                ['Mobile', `${data.phoneMasked ?? '—'}${data.phoneVerified ? ' · verified' : ''}`],
                ['Signed up with', data.signupMethod ?? '—'],
                ['Intent', label(data.primaryIntent)],
                ['Joined', formatDateTime(data.createdAt)],
                ['Last seen', formatDateTime(data.lastSeenAt)],
                ...(data.suspendedAt ? ([['Suspended', `${formatDateTime(data.suspendedAt)} · ${data.suspendedReason ?? ''}`]] as const) : []),
                ['Pre-orders / grievances', `${data.counts.preorders} / ${data.counts.grievances}`],
              ]}
            />
          </Section>
          <Section title="Sign-in methods">
            <KeyValueList items={data.identities.map((identity) => [label(identity.provider), `since ${formatDateTime(identity.createdAt)} · last ${formatDateTime(identity.lastSignInAt)}`] as const)} />
          </Section>
          {data.memberships.length > 0 ? (
            <Section title="Seller memberships">
              <KeyValueList items={data.memberships.map((membership) => [membership.organisationName, `${label(membership.role)} · ${label(membership.status)}`] as const)} />
            </Section>
          ) : null}
          {data.roleAssignments.length > 0 ? (
            <Section title="Platform roles">
              <KeyValueList items={data.roleAssignments.map((assignment) => [assignment.role, `granted ${formatDateTime(assignment.grantedAt)} by ${assignment.grantedByLabel}`] as const)} />
            </Section>
          ) : null}
          <Section title="Audit trail" description="Decisions about this account, newest first.">
            <AuditEntries entries={data.history} />
          </Section>
        </div>
        <div className="flex flex-col gap-gutter-lg">
          {forms.map((spec) => (
            <DecisionForm key={spec.id} spec={spec} action={runAdminAction} showResult={spec.id === 'reveal'} />
          ))}
        </div>
      </div>
    </>
  );
}

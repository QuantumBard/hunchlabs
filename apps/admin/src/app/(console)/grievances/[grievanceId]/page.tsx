import { PLATFORM_PERMISSIONS } from '@hunchlabs/auth';
import { StatusBadge } from '@hunchlabs/ui';

import { AuditTrail } from '@/components/audit-trail';
import { DecisionForm } from '@/components/decision-form';
import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { KeyValueList, PageHeader, Section } from '@/components/page-header';
import { SlaBadge } from '@/components/sla-badge';
import { runAdminAction } from '@/lib/actions/admin-action';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import type { DecisionSpec } from '@/lib/decisions/rules';
import { grievanceResolveSpec } from '@/lib/decisions/specs';
import { formatDateTime, label } from '@/lib/format';
import { sectionPermissions } from '@/lib/nav';

export const dynamic = 'force-dynamic';

export default async function GrievancePage({ params }: { params: Promise<{ grievanceId: string }> }) {
  const { grievanceId } = await params;
  const { staff, accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/grievances') });
  if (!allowed) return <NoAccess section="grievances" />;
  const client = createAdminClient(accessToken);
  const grievance = await load('GET /v1/admin/grievances/:grievanceId', () => client.money.grievance(grievanceId));
  if (!grievance.ok) {
    return (
      <>
        <PageHeader title="Grievance" description={`Grievance ${grievanceId}`} />
        <EndpointState error={grievance.error} subject="this grievance" />
      </>
    );
  }
  const data = grievance.data;
  const now = new Date();
  const revalidate = `/grievances/${grievanceId}`;
  const blocked = staff.permissions.includes(PLATFORM_PERMISSIONS.GRIEVANCE_MANAGE) ? null : 'Your role cannot act on grievances.';
  const forms: DecisionSpec[] = [
    {
      id: `${grievanceId}-ack`,
      title: 'Acknowledge',
      description: 'Sends the acknowledgement with a copy of the complaint as recorded.',
      route: 'grievance.acknowledge',
      params: { grievanceId },
      submitLabel: 'Acknowledge',
      reasonField: 'body',
      reasonLabel: 'Message to the buyer',
      reasonMax: 5_000,
      disabledReason: blocked ?? (data.acknowledgedAt ? `Acknowledged ${formatDateTime(data.acknowledgedAt)}.` : null),
      revalidate,
    },
    grievanceResolveSpec(data, blocked, formatDateTime),
  ];
  return (
    <>
      <PageHeader title={`${data.ticketNumber} · ${data.subject}`} description={label(data.category)} />
      <div className="grid grid-cols-1 gap-gutter-lg xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="flex flex-col gap-gutter-lg">
          <Section title="Timers">
            <KeyValueList
              items={[
                ['Status', <StatusBadge key="status" kind="grievance" status={data.status} />],
                ['Acknowledge (48 h)', <SlaBadge key="ack" noun="Acknowledgement" startAt={data.createdAt} dueAt={data.acknowledgeBy} doneAt={data.acknowledgedAt} now={now} />],
                ['Resolve (1 month)', <SlaBadge key="resolve" noun="Resolution" startAt={data.createdAt} dueAt={data.resolveBy} doneAt={data.resolvedAt} now={now} />],
                ['Opened', formatDateTime(data.createdAt)],
                ['Pre-order', data.preorderId ?? '—'],
                ['Resolution', data.resolution ?? '—'],
              ]}
            />
          </Section>
          <Section title="Messages">
            <ol className="flex flex-col gap-gutter-sm">
              {data.messages.map((message) => (
                <li key={message.id} className="rounded-md border border-slate p-gutter-md">
                  <p className="font-label text-label-sm text-muted">
                    {label(message.authorRole)} · {formatDateTime(message.createdAt)}
                    {message.evidenceAssetIds.length > 0 ? ` · ${message.evidenceAssetIds.length} attachment(s)` : ''}
                  </p>
                  <p className="whitespace-pre-wrap text-body-md text-cloud">{message.body}</p>
                </li>
              ))}
            </ol>
          </Section>
          <AuditTrail client={client} resourceType="Grievance" resourceId={grievanceId} />
        </div>
        <div className="flex flex-col gap-gutter-lg">
          {forms.map((spec) => (
            <DecisionForm key={spec.id} spec={spec} action={runAdminAction} />
          ))}
        </div>
      </div>
    </>
  );
}

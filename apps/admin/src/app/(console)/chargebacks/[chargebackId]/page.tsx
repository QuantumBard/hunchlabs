import { PLATFORM_PERMISSIONS } from '@hunchlabs/auth';
import { Badge } from '@hunchlabs/ui';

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
import { formatDateTime, formatMoney, label } from '@/lib/format';
import { sectionPermissions } from '@/lib/nav';

export const dynamic = 'force-dynamic';

export default async function ChargebackPage({ params }: { params: Promise<{ chargebackId: string }> }) {
  const { chargebackId } = await params;
  const { staff, accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/chargebacks') });
  if (!allowed) return <NoAccess section="chargebacks" />;
  const client = createAdminClient(accessToken);
  const chargeback = await load('GET /v1/admin/chargebacks/:chargebackId', () => client.money.chargeback(chargebackId));
  if (!chargeback.ok) {
    return (
      <>
        <PageHeader title="Chargeback" description={`Chargeback ${chargebackId}`} />
        <EndpointState error={chargeback.error} subject="this chargeback" />
      </>
    );
  }
  const data = chargeback.data;
  const open = data.status === 'OPEN';
  const blocked = staff.permissions.includes(PLATFORM_PERMISSIONS.REFUND_EXECUTE) ? null : 'Only FINANCE responds to chargebacks.';
  const revalidate = `/chargebacks/${chargebackId}`;
  const forms: DecisionSpec[] = [
    {
      id: `${chargebackId}-evidence`,
      title: 'Submit the evidence pack',
      description: 'Accepted terms (checksum and time), the batch timeline, shipment and delivery proof, buyer messages.',
      route: 'chargeback.submitEvidence',
      params: { chargebackId },
      submitLabel: 'Submit evidence',
      // The API takes uploaded evidence files (`evidenceAssetIds`); staff uploads are not built yet.
      reasonField: null,
      disabledReason: blocked ?? (open ? 'Attaching evidence files from the console is not available yet.' : `Status is ${label(data.status)}.`),
      revalidate,
    },
    {
      id: `${chargebackId}-accept`,
      title: 'Accept the chargeback',
      description: 'Cheaper than fighting when the batch has not locked; the loss is recovered per the seller agreement.',
      route: 'chargeback.accept',
      params: { chargebackId },
      submitLabel: 'Accept chargeback',
      tone: 'destructive',
      reasonField: 'note',
      disabledReason: blocked ?? (open ? null : `Status is ${label(data.status)}.`),
      revalidate,
    },
  ];
  return (
    <>
      <PageHeader title={`Chargeback ${data.providerDisputeId}`} description={`Payment ${data.paymentId}`} />
      <div className="grid grid-cols-1 gap-gutter-lg xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="flex flex-col gap-gutter-lg">
          <Section title="Dispute">
            <KeyValueList
              items={[
                ['Status', <Badge key="status" tone={open ? 'warning' : 'neutral'}>{label(data.status)}</Badge>],
                ['Respond by', <SlaBadge key="due" noun="Response" startAt={data.createdAt} dueAt={data.respondBy} doneAt={open ? null : data.respondBy} now={new Date()} />],
                ['Amount', formatMoney(data.amountMinor)],
                ['Reason code', data.reasonCode],
                ['Evidence files', String(data.evidenceAssetIds.length)],
                ['Received', formatDateTime(data.createdAt)],
              ]}
            />
          </Section>
          <AuditTrail client={client} resourceType="Chargeback" resourceId={chargebackId} />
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

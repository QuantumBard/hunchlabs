import { PLATFORM_PERMISSIONS } from '@hunchlabs/auth';
import { StatusBadge } from '@hunchlabs/ui';

import { AuditTrail } from '@/components/audit-trail';
import { DecisionForm } from '@/components/decision-form';
import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { KeyValueList, PageHeader, Section } from '@/components/page-header';
import { runAdminAction } from '@/lib/actions/admin-action';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import { type DecisionSpec, manualRefundRecordBlock, requesterLabel } from '@/lib/decisions/rules';
import { manualRefundApproveSpec, manualRefundSpec } from '@/lib/decisions/specs';
import { formatDateTime, formatMoney, label } from '@/lib/format';
import { sectionPermissions } from '@/lib/nav';

export const dynamic = 'force-dynamic';

export default async function RefundPage({ params }: { params: Promise<{ refundId: string }> }) {
  const { refundId } = await params;
  const { staff, accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/refunds') });
  if (!allowed) return <NoAccess section="refunds" />;
  const client = createAdminClient(accessToken);
  const refund = await load('GET /v1/admin/refunds/:refundId', () => client.money.refund(refundId));
  const revalidate = `/refunds/${refundId}`;
  const blocked = staff.permissions.includes(PLATFORM_PERMISSIONS.REFUND_EXECUTE) ? null : 'Only FINANCE executes refunds.';
  const retry: DecisionSpec = {
    id: `${refundId}-retry`,
    title: 'Retry through the provider',
    route: 'refund.retry',
    params: { refundId },
    submitLabel: 'Retry refund',
    reasonField: 'note',
    disabledReason: blocked ?? (refund.ok && refund.data.status !== 'FAILED' ? 'Only a failed refund can be retried.' : null),
    revalidate,
  };
  const manual = manualRefundSpec(refundId, refund.ok ? refund.data.amountMinor : null, refund.ok ? manualRefundRecordBlock(refund.data, staff) : blocked);
  const manualApprove = refund.ok ? manualRefundApproveSpec(refund.data, staff) : null;
  return (
    <>
      <PageHeader title="Refund" description={`Refund ${refundId}`} />
      {refund.ok ? (
        <div className="grid grid-cols-1 gap-gutter-lg xl:grid-cols-[minmax(0,1fr)_420px]">
          <div className="flex flex-col gap-gutter-lg">
            <Section title="Details">
              <KeyValueList
                items={[
                  ['Status', <StatusBadge key="status" kind="refund" status={refund.data.status} />],
                  ['Amount', formatMoney(refund.data.amountMinor)],
                  ['Reason', label(refund.data.reason)],
                  ['Failure', refund.data.failureCode ?? '—'],
                  ['Attempts', String(refund.data.attempts)],
                  ['Pre-order', refund.data.preorderId],
                  ['Initiated', formatDateTime(refund.data.initiatedAt)],
                ]}
              />
            </Section>
            {refund.data.manualPayment ? (
              <Section title="Manual payment">
                <KeyValueList
                  items={[
                    ['UTR / RRN', refund.data.manualPayment.bankReference],
                    ['Recorded by', refund.data.manualPayment.recordedById ? requesterLabel(refund.data.manualPayment.recordedById, staff) : '—'],
                    ['Recorded at', refund.data.manualPayment.recordedAt ? formatDateTime(refund.data.manualPayment.recordedAt) : '—'],
                  ]}
                />
              </Section>
            ) : null}
            <AuditTrail client={client} resourceType="Refund" resourceId={refundId} />
          </div>
          <div className="flex flex-col gap-gutter-lg">
            <DecisionForm spec={retry} action={runAdminAction} />
            <DecisionForm spec={manual} action={runAdminAction} />
            {manualApprove && refund.data.manualPayment ? <DecisionForm spec={manualApprove} action={runAdminAction} /> : null}
          </div>
        </div>
      ) : (
        <EndpointState error={refund.error} subject="this refund" />
      )}
    </>
  );
}

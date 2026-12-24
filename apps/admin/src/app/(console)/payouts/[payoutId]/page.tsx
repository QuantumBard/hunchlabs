import { StatusBadge } from '@hunchlabs/ui';

import { AuditTrail } from '@/components/audit-trail';
import { DecisionForm } from '@/components/decision-form';
import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { KeyValueList, PageHeader, Section } from '@/components/page-header';
import { runAdminAction } from '@/lib/actions/admin-action';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import { requesterLabel } from '@/lib/decisions/rules';
import { payoutApproveSpec, payoutRejectSpec, payoutVerifyPoSpec } from '@/lib/decisions/specs';
import { formatDateTime, formatMoney, label } from '@/lib/format';
import { sectionPermissions } from '@/lib/nav';

export const dynamic = 'force-dynamic';

export default async function PayoutPage({ params }: { params: Promise<{ payoutId: string }> }) {
  const { payoutId } = await params;
  const { staff, accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/payouts') });
  if (!allowed) return <NoAccess section="payout approvals" />;
  const client = createAdminClient(accessToken);
  const payout = await load('GET /v1/admin/payouts/:payoutId', () => client.money.payout(payoutId));
  if (!payout.ok) {
    return (
      <>
        <PageHeader title="Payout" description={`Payout ${payoutId}`} />
        <EndpointState error={payout.error} subject="this payout" />
      </>
    );
  }
  const data = payout.data;
  const advance = data.type === 'PRODUCTION_ADVANCE';
  const verify = advance ? payoutVerifyPoSpec(data, staff) : null;
  const approve = payoutApproveSpec(data, staff);
  const reject = payoutRejectSpec(data, staff);
  return (
    <>
      <PageHeader title={`Payout · ${label(data.type)}`} description={`Batch ${data.batchId}`} />
      <div className="grid grid-cols-1 gap-gutter-lg xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="flex flex-col gap-gutter-lg">
          <Section title="Who asked">
            <KeyValueList
              items={[
                ['Requested by', requesterLabel(data.requestedById, staff)],
                ['Status', <StatusBadge key="status" kind="payout" status={data.status} />],
                ['Scheduled for', formatDateTime(data.scheduledFor)],
                ...(advance
                  ? ([['PO verified by', data.poVerifiedById ? `${requesterLabel(data.poVerifiedById, staff)} · ${formatDateTime(data.poVerifiedAt)}` : 'Not yet verified']] as const)
                  : []),
                ['Approved by', data.approvedById ? `${requesterLabel(data.approvedById, staff)} · ${formatDateTime(data.approvedAt)}` : '—'],
              ]}
            />
          </Section>
          {advance ? (
            <Section title="Supplier PO">
              <KeyValueList
                items={[
                  ['Supplier', data.supplierName ?? '—'],
                  ['Supplier GSTIN', data.supplierGstin ?? '—'],
                  ['PO amount', data.supplierPoAmountMinor === null ? '—' : formatMoney(data.supplierPoAmountMinor)],
                  [
                    'PO documents',
                    data.poAssetIds.length === 0 ? (
                      'None attached'
                    ) : (
                      <span className="flex flex-wrap gap-gutter-sm">
                        {data.poAssetIds.map((assetId, index) => (
                          <a
                            key={assetId}
                            href={`/files/${assetId}?payout=${data.id}`}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="font-label text-label-lg text-cloud underline underline-offset-2"
                          >
                            Open PO document {index + 1}
                          </a>
                        ))}
                      </span>
                    ),
                  ],
                ]}
              />
            </Section>
          ) : null}
          <Section title="Breakdown">
            <KeyValueList
              items={[
                ['Gross', formatMoney(data.grossMinor)],
                ['Commission', formatMoney(-data.commissionMinor)],
                ['GST on commission', formatMoney(-data.gstOnCommissionMinor)],
                ['TCS', formatMoney(-data.tcsMinor)],
                ['TDS', formatMoney(-data.tdsMinor)],
                ['Adjustments', formatMoney(data.adjustmentsMinor)],
                ['Net to seller', formatMoney(data.netMinor)],
              ]}
            />
          </Section>
          <AuditTrail client={client} resourceType="Payout" resourceId={payoutId} />
        </div>
        <div className="flex flex-col gap-gutter-lg">
          {verify ? <DecisionForm spec={verify} action={runAdminAction} /> : null}
          <DecisionForm spec={approve} action={runAdminAction} />
          <DecisionForm spec={reject} action={runAdminAction} />
        </div>
      </div>
    </>
  );
}

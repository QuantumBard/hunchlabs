import { PLATFORM_PERMISSIONS } from '@hunchlabs/auth';
import { Badge, StatePanel } from '@hunchlabs/ui';

import { DecisionForm } from '@/components/decision-form';
import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { KeyValueList, PageHeader, Section } from '@/components/page-header';
import { runAdminAction } from '@/lib/actions/admin-action';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import { formatDateTime, formatMoney, todayIst } from '@/lib/format';
import { sectionPermissions } from '@/lib/nav';

export const dynamic = 'force-dynamic';

/** Plan 02 I-2: provider captured/refunded against the ledger, per IST day. */
export default async function ReconciliationPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { staff, accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/reconciliation') });
  if (!allowed) return <NoAccess section="reconciliation" />;
  const requested = (await searchParams)['date'];
  const date = requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? requested : todayIst();
  const client = createAdminClient(accessToken);
  const [daily, discrepancies] = await Promise.all([
    load('GET /v1/admin/reconciliation/daily', () => client.api.admin.dailyReconciliation(date)),
    load('GET /v1/admin/reconciliation/discrepancies', () => client.money.discrepancies({ status: 'OPEN', limit: 50 })),
  ]);
  const canResolve = staff.permissions.includes(PLATFORM_PERMISSIONS.REFUND_EXECUTE) || staff.permissions.includes(PLATFORM_PERMISSIONS.PAYOUT_APPROVE);
  return (
    <>
      <PageHeader
        title="Reconciliation"
        description="Daily provider-against-ledger check and the open discrepancies it raised."
        actions={
          <form className="flex items-end gap-gutter-sm">
            <label className="flex flex-col gap-gutter-xs font-label text-label-sm text-muted">
              Day (IST)
              <input type="date" name="date" defaultValue={date} className="rounded-md border border-slate bg-obsidian px-gutter-sm py-gutter-xs text-cloud" />
            </label>
            <button type="submit" className="rounded-md border border-slate px-gutter-md py-gutter-xs text-cloud hover:bg-slate/60">
              Show
            </button>
          </form>
        }
      />
      <Section title={`Daily check · ${date}`}>
        {daily.ok ? (
          <>
            <Badge tone={daily.data.balanced ? 'success' : 'error'}>{daily.data.balanced ? 'Balanced' : `Out by ${formatMoney(daily.data.differenceMinor)}`}</Badge>
            <KeyValueList
              items={[
                ['Captured (provider / ledger)', `${formatMoney(daily.data.providerCapturedMinor)} / ${formatMoney(daily.data.ledgerCapturedMinor)}`],
                ['Refunded (provider / ledger)', `${formatMoney(daily.data.providerRefundedMinor)} / ${formatMoney(daily.data.ledgerRefundedMinor)}`],
                ['Provider fees', formatMoney(daily.data.providerFeesMinor)],
                ['Generated', formatDateTime(daily.data.generatedAt)],
              ]}
            />
            {daily.data.mismatches.length > 0 ? (
              <KeyValueList items={daily.data.mismatches.map((row) => [`${row.kind} · ${row.reference}`, `${formatMoney(row.providerMinor)} provider / ${formatMoney(row.ledgerMinor)} ledger`] as const)} />
            ) : null}
          </>
        ) : (
          <EndpointState error={daily.error} subject="the daily reconciliation" />
        )}
      </Section>
      <Section title="Open discrepancies">
        {discrepancies.ok ? (
          discrepancies.data.items.length === 0 ? (
            <StatePanel kind="empty" title="No open discrepancies" description="Every run so far reconciles." />
          ) : (
            discrepancies.data.items.map((row) => (
              <details key={row.id} className="rounded-md border border-slate p-gutter-md">
                <summary className="cursor-pointer text-body-md text-cloud">
                  {row.runDate} · {row.kind} · {row.reference} · diff {formatMoney(row.diffMinor)}
                </summary>
                <div className="mt-gutter-md">
                  <DecisionForm
                    action={runAdminAction}
                    spec={{
                      id: `${row.id}-resolve`,
                      title: 'Close discrepancy',
                      route: 'discrepancy.resolve',
                      params: { discrepancyId: row.id },
                      submitLabel: 'Close',
                      choiceField: 'status',
                      choices: [
                        { value: 'RESOLVED', label: 'Resolved (ledger corrected)' },
                        { value: 'IGNORED', label: 'Ignore (explained)' },
                      ],
                      reasonField: 'note',
                      disabledReason: canResolve ? null : 'Only FINANCE closes discrepancies.',
                      revalidate: '/reconciliation',
                    }}
                  />
                </div>
              </details>
            ))
          )
        ) : (
          <EndpointState error={discrepancies.error} subject="discrepancies" />
        )}
      </Section>
    </>
  );
}

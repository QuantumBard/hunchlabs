import { Badge } from '@hunchlabs/ui';

import { DecisionForm } from '@/components/decision-form';
import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { KeyValueList, PageHeader, Section } from '@/components/page-header';
import { QueueTable } from '@/components/queue-table';
import { runAdminAction } from '@/lib/actions/admin-action';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import type { DecisionSpec } from '@/lib/decisions/rules';
import { formatDateTime, label } from '@/lib/format';
import { sectionPermissions } from '@/lib/nav';

export const dynamic = 'force-dynamic';

const RESOLUTIONS = [
  { value: 'DISMISSED', label: 'Dismiss' },
  { value: 'PREORDER_VOIDED', label: 'Pre-order voided' },
  { value: 'SELLER_WARNED', label: 'Seller warned' },
  { value: 'SELLER_SUSPENDED', label: 'Seller suspended' },
];

/** Plan 02 §8.2: self-funding, linked buyers, shared instruments, concentration, late surges. */
export default async function RiskPage() {
  const { staff, accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/risk') });
  if (!allowed) return <NoAccess section="the risk queue" />;
  const client = createAdminClient(accessToken);
  const [queue, signals] = await Promise.all([
    load('GET /v1/admin/queues/risk', () => client.api.admin.queue('risk', { limit: 50 })),
    load('GET /v1/admin/risk-signals', () => client.money.riskSignals({ resolved: 'false', limit: 50 })),
  ]);
  return (
    <>
      <PageHeader title="Risk queue" description="Held pre-orders never count toward a batch goal. Void, hold or dismiss with a reason." />
      {queue.ok ? <QueueTable items={queue.data.items} hrefFor={() => '/risk'} now={new Date()} viewerId={staff.userId} /> : <EndpointState error={queue.error} subject="the risk queue" />}
      <Section title="Open signals" description="Details are redacted (hashes and counts, no raw PII).">
        {signals.ok ? (
          signals.data.items.map((signal) => {
            const forms: DecisionSpec[] = [
              {
                id: `${signal.id}-resolve`,
                title: 'Resolve signal',
                route: 'riskSignal.resolve',
                params: { signalId: signal.id },
                submitLabel: 'Resolve',
                choiceField: 'resolution',
                choices: RESOLUTIONS,
                reasonField: 'note',
                reasonMax: 1_000,
                revalidate: '/risk',
              },
              ...(signal.preorderId
                ? [
                    {
                      id: `${signal.id}-void`,
                      title: 'Void pre-order (fraud)',
                      description: 'Full refund; the pre-order is excluded from the batch goal.',
                      route: 'preorder.void' as const,
                      params: { preorderId: signal.preorderId },
                      submitLabel: 'Void pre-order',
                      tone: 'destructive' as const,
                      reasonField: 'reason',
                      reasonMax: 1_000,
                      fixed: { riskSignalIds: [signal.id] },
                      revalidate: '/risk',
                    },
                  ]
                : []),
              ...(signal.batchId
                ? [
                    {
                      id: `${signal.id}-hold`,
                      title: 'Place batch on risk hold',
                      route: 'batch.riskHold' as const,
                      params: { batchId: signal.batchId },
                      submitLabel: 'Place hold',
                      tone: 'destructive' as const,
                      reasonField: 'reason',
                      reasonMax: 1_000,
                      fixed: { hold: true },
                      revalidate: '/risk',
                    },
                  ]
                : []),
            ];
            return (
              <details key={signal.id} className="rounded-md border border-slate p-gutter-md">
                <summary className="flex cursor-pointer flex-wrap items-center gap-gutter-sm text-body-md text-cloud">
                  <Badge tone={signal.score >= 70 ? 'error' : 'warning'}>Score {signal.score}</Badge>
                  {label(signal.code)} · {formatDateTime(signal.createdAt)}
                </summary>
                <div className="mt-gutter-md flex flex-col gap-gutter-md">
                  <KeyValueList
                    items={[
                      ['Batch', signal.batchId ?? '—'],
                      ['Pre-order', signal.preorderId ?? '—'],
                      ['Details', Object.entries(signal.details).map(([key, value]) => `${label(key)}: ${String(value)}`).join(' · ') || '—'],
                    ]}
                  />
                  <div className="grid grid-cols-1 gap-gutter-md 2xl:grid-cols-3">
                    {forms.map((spec) => (
                      <DecisionForm key={spec.id} spec={spec} action={runAdminAction} />
                    ))}
                  </div>
                </div>
              </details>
            );
          })
        ) : (
          <EndpointState error={signals.error} subject="risk signals" />
        )}
      </Section>
    </>
  );
}

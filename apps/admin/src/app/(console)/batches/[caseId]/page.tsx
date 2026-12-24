import { PLATFORM_PERMISSIONS } from '@hunchlabs/auth';
import { Badge, StatusBadge } from '@hunchlabs/ui';

import { CaseReview, SubjectDrift } from '@/components/case-review';
import { DecisionForm } from '@/components/decision-form';
import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { KeyValueList, PageHeader, Section } from '@/components/page-header';
import { runAdminAction } from '@/lib/actions/admin-action';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import { batchSubject } from '@/lib/decisions/case-subject';
import type { DecisionSpec } from '@/lib/decisions/rules';
import { termsDiff } from '@/lib/decisions/terms-diff';
import { formatMoney, label } from '@/lib/format';
import { sectionPermissions } from '@/lib/nav';

export const dynamic = 'force-dynamic';

export default async function BatchCasePage({ params }: { params: Promise<{ caseId: string }> }) {
  const { caseId } = await params;
  const { staff, accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/batches') });
  if (!allowed) return <NoAccess section="batch terms review" />;
  const client = createAdminClient(accessToken);
  const revalidate = `/batches/${caseId}`;
  const kase = await load('GET /v1/admin/moderation/cases/:caseId', () => client.moderation.caseDetail(caseId));
  if (!kase.ok) {
    return (
      <>
        <PageHeader title="Batch terms review" description={`Case ${caseId}`} />
        <EndpointState error={kase.error} subject="this case" />
      </>
    );
  }
  const batchId = kase.data.subjectId;
  const { parts, drift } = batchSubject(kase.data.subject);
  const { batch, preview } = parts;
  const canIntervene = staff.permissions.includes(PLATFORM_PERMISSIONS.BATCH_INTERVENE);
  const interventions: DecisionSpec[] = batch
    ? [
        {
          id: `${batchId}-hold`,
          title: batch.riskHold ? 'Lift risk hold' : 'Place risk hold',
          description: 'A risk hold freezes later releases to the seller until it is lifted.',
          route: 'batch.riskHold',
          params: { batchId },
          submitLabel: batch.riskHold ? 'Lift hold' : 'Place hold',
          tone: 'destructive',
          reasonField: 'reason',
          fixed: { hold: !batch.riskHold },
          disabledReason: canIntervene ? null : 'Your role cannot intervene on batches.',
          revalidate,
        },
        {
          id: `${batchId}-fail`,
          title: 'Force-fail batch',
          description: 'Ends the batch as not funded; every buyer is refunded in full.',
          route: 'batch.forceFail',
          params: { batchId },
          submitLabel: 'Force-fail',
          tone: 'destructive',
          reasonField: 'reason',
          fields: [{ name: 'confirm', label: 'I understand every buyer is refunded', kind: 'checkbox', required: true }],
          disabledReason: canIntervene ? null : 'Your role cannot intervene on batches.',
          revalidate,
        },
      ]
    : [];

  return (
    <>
      <PageHeader title={parts.product ? `Batch terms: ${parts.product.title}${batch ? ` #${batch.number}` : ''}` : 'Batch terms review'} description={`Batch ${batchId}`} />
      <CaseReview kase={kase.data} client={client} revalidate={revalidate} canDecide={staff.permissions.includes(PLATFORM_PERMISSIONS.MODERATION_DECIDE)} now={new Date()}>
        <SubjectDrift parts={drift} />
        {batch ? (
          <>
            <Section title="Batch">
              <KeyValueList
                items={[
                  ['Status', <StatusBadge key="status" kind="batch" status={batch.status} />],
                  ['Payment mode', label(batch.paymentMode)],
                  ['Risk hold', batch.riskHold ? <Badge key="hold" tone="error">On hold</Badge> : 'No'],
                  ['Confirmed pre-orders', String(batch.counters.confirmedPreorderCount)],
                  ['Committed', `${batch.counters.committedUnits} units · ${formatMoney(batch.counters.committedCapitalMinor)}`],
                ]}
              />
            </Section>
            <Section title="Terms diff" description="Published version against the version under review. Changed rows are highlighted.">
              {batch.draftTerms ?? batch.terms ? (
                <div className="overflow-x-auto rounded-md border border-slate">
                  <table className="w-full text-left text-body-md">
                    <thead className="bg-obsidian font-label text-label-sm text-muted">
                      <tr>
                        <th className="px-gutter-md py-gutter-sm">Term</th>
                        <th className="px-gutter-md py-gutter-sm">Published</th>
                        <th className="px-gutter-md py-gutter-sm">Proposed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {termsDiff(batch.draftTerms ? batch.terms : null, (batch.draftTerms ?? batch.terms)!).map((row) => (
                        <tr key={row.field} className={row.changed ? 'border-t border-slate bg-warning/10' : 'border-t border-slate'}>
                          <td className="px-gutter-md py-gutter-sm text-muted">{row.label}</td>
                          <td className="px-gutter-md py-gutter-sm text-cloud">{row.current}</td>
                          <td className="px-gutter-md py-gutter-sm text-cloud">
                            {row.proposed}
                            {row.changed ? <Badge tone="warning" className="ml-gutter-xs">Changed</Badge> : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-body-md text-muted">No terms submitted.</p>
              )}
            </Section>
          </>
        ) : (
          <p className="text-body-md text-muted">The case has no batch snapshot.</p>
        )}
        <Section title="Compliance checks" description="Submit blockers and net-proceeds preview from the canonical buyer-facing render.">
          {preview ? (
            <>
              {preview.submitBlockers.length === 0 ? (
                <Badge tone="success">No blockers</Badge>
              ) : (
                <ul className="flex flex-col gap-gutter-xs">
                  {preview.submitBlockers.map((issue) => (
                    <li key={`${issue.code}-${issue.path.join('.')}`} className="text-body-md text-cloud">
                      <Badge tone="error">{issue.code}</Badge> {issue.message} <span className="text-muted">({issue.path.join('.') || 'batch'})</span>
                    </li>
                  ))}
                </ul>
              )}
              <KeyValueList items={preview.netProceeds.lines.map((line) => [line.label, formatMoney(line.amountMinor)] as const)} />
            </>
          ) : (
            <p className="text-body-md text-muted">No preview in the snapshot.</p>
          )}
        </Section>
        {interventions.length > 0 ? (
          <Section title="Interventions" description="Step-up required. Each one is recorded with your reason.">
            <div className="grid grid-cols-1 gap-gutter-md 2xl:grid-cols-2">
              {interventions.map((spec) => (
                <DecisionForm key={spec.id} spec={spec} action={runAdminAction} />
              ))}
            </div>
          </Section>
        ) : null}
      </CaseReview>
    </>
  );
}

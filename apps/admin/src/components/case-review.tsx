import type { ModerationCaseDetailDto } from '@hunchlabs/contracts';
import { Badge, StatusBadge } from '@hunchlabs/ui';
import type { ReactNode } from 'react';

import { runAdminAction } from '@/lib/actions/admin-action';
import type { AdminClient } from '@/lib/api/admin-client';
import { moderationDecisionSpec } from '@/lib/decisions/specs';
import { formatDateTime, label } from '@/lib/format';

import { AuditTrail } from './audit-trail';
import { DecisionForm } from './decision-form';
import { KeyValueList, Section } from './page-header';
import { SlaBadge } from './sla-badge';

function submissionText(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

export function CaseSummary({ kase, now }: { kase: ModerationCaseDetailDto; now: Date }) {
  const submission = Object.entries(kase.submission);
  return (
    <Section title="Case">
      <KeyValueList
        items={[
          ['Status', <Badge key="status" tone={kase.status === 'OPEN' ? 'warning' : 'neutral'}>{label(kase.status)}</Badge>],
          ['Review SLA', <SlaBadge key="sla" startAt={kase.createdAt} dueAt={kase.slaDueAt} doneAt={kase.decidedAt} now={now} />],
          ...(kase.organisation
            ? ([
                [
                  'Seller',
                  <span key="org" className="flex flex-wrap items-center gap-gutter-xs">
                    {kase.organisation.displayName}
                    <StatusBadge kind="seller" status={kase.organisation.verificationStatus} />
                    <Badge tone="neutral">{label(kase.organisation.tier)}</Badge>
                    {kase.organisation.status !== 'ACTIVE' ? <Badge tone="error">{label(kase.organisation.status)}</Badge> : null}
                  </span>,
                ],
              ] as const)
            : []),
          ['Subject', `${label(kase.subjectType)} · ${kase.subjectId}${kase.subjectVersion !== null ? ` · version ${kase.subjectVersion}` : ''}`],
          ['Policy', `${kase.policyCode} · priority ${kase.priority}`],
          ['Opened', formatDateTime(kase.createdAt)],
          ['Last decision', kase.decision ? `${label(kase.decision)} · ${formatDateTime(kase.decidedAt)}` : 'None yet'],
          ...(kase.sellerVisibleNotes ? ([['Message to seller', kase.sellerVisibleNotes]] as const) : []),
          ...(kase.internalNotesRestricted ? ([['Internal reason', kase.internalNotesRestricted]] as const) : []),
          ...submission.map(([key, value]) => [`Submitted: ${label(key)}`, submissionText(value)] as const),
        ]}
      />
      {kase.history.length > 0 ? (
        <details>
          <summary className="cursor-pointer font-label text-label-sm text-muted">Earlier cases for this subject ({kase.history.length})</summary>
          <ul className="mt-gutter-sm flex flex-col gap-gutter-xs">
            {kase.history.map((entry) => (
              <li key={entry.id} className="text-body-md text-cloud">
                {formatDateTime(entry.createdAt)} · {label(entry.status)}
                {entry.decision ? ` · ${label(entry.decision)} ${formatDateTime(entry.decidedAt)}` : ''}
                {entry.sellerVisibleNotes ? <span className="block text-muted">{entry.sellerVisibleNotes}</span> : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </Section>
  );
}

/** Snapshot parts that did not match their contract: shown, never silently dropped. */
export function SubjectDrift({ parts }: { parts: readonly string[] }) {
  if (parts.length === 0) return null;
  return (
    <p role="note" className="rounded-md border border-warning/60 bg-warning/10 p-gutter-sm text-body-md text-cloud">
      Some reviewer data did not match the API contract and is not shown: {parts.join(', ')}. Review the seller&apos;s submission another way before deciding.
    </p>
  );
}

/** Case page body: subject details (children), the decision form and the audit trail. */
export function CaseReview({
  kase,
  client,
  revalidate,
  canDecide,
  now,
  seededChecklist = null,
  children,
}: {
  kase: ModerationCaseDetailDto;
  client: AdminClient;
  revalidate: string;
  canDecide: boolean;
  now: Date;
  seededChecklist?: ReadonlyArray<{ code: string; autoResult: string | null }> | null;
  children?: ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 gap-gutter-lg xl:grid-cols-[minmax(0,1fr)_420px]">
      <div className="flex min-w-0 flex-col gap-gutter-lg">
        <CaseSummary kase={kase} now={now} />
        {children}
      </div>
      <div className="flex flex-col gap-gutter-lg">
        <DecisionForm spec={moderationDecisionSpec(kase, revalidate, canDecide, seededChecklist)} action={runAdminAction} />
        <AuditTrail client={client} resourceType="ModerationCase" resourceId={kase.id} />
      </div>
    </div>
  );
}

import type { StaffApprovalRequestDto } from '@hunchlabs/contracts';
import { Badge, type BadgeTone } from '@hunchlabs/ui';

import type { AdminAction } from '@/lib/actions/types';
import { approvalActions, type DecisionSpec, type Viewer } from '@/lib/decisions/rules';
import { formatDateTime, label } from '@/lib/format';

import { DecisionForm } from './decision-form';
import { KeyValueList } from './page-header';

const STATUS_TONES: Record<StaffApprovalRequestDto['status'], BadgeTone> = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'error',
  CANCELLED: 'neutral',
  EXPIRED: 'neutral',
};

export function approvalTitle(request: StaffApprovalRequestDto): string {
  if (request.kind === 'PLATFORM_ROLE_GRANT') return `Grant ${request.role ?? 'role'} to ${request.targetLabel}`;
  if (request.recoveryType === 'MFA_RESET') return `Reset authenticator for ${request.targetLabel}`;
  return `Replace ${request.contactType ?? 'contact'} for ${request.targetLabel}`;
}

function evidenceSummary(request: StaffApprovalRequestDto): string {
  const evidence = request.evidence as Record<string, unknown> | null;
  if (!evidence) return '—';
  return Object.entries(evidence)
    .map(([key, value]) => (value === true ? `${label(key)} ✓` : `${label(key)}: ${String(value)}`))
    .join(' · ');
}

/**
 * One maker-checker request: who asked, the evidence, and approve/reject forms that follow the
 * same rules as the API (approver ≠ requester ≠ target; a requester can only withdraw).
 */
export function ApprovalCard({
  request,
  viewer,
  action,
  approveRoute,
  rejectRoute,
  revalidate,
}: {
  request: StaffApprovalRequestDto;
  viewer: Viewer;
  action: AdminAction;
  approveRoute: 'staff.approveGrant' | 'recovery.approve';
  rejectRoute: 'staff.rejectGrant' | 'recovery.reject';
  revalidate: string;
}) {
  const rules = approvalActions(request, viewer);
  const needsContact = request.kind === 'ACCOUNT_RECOVERY' && request.recoveryType !== 'MFA_RESET';
  const approve: DecisionSpec = {
    id: `${request.id}-approve`,
    title: 'Approve',
    ...(needsContact ? { description: `Re-enter the new ${request.contactType ?? 'contact'} from the evidence. It must match ${request.newContactMasked ?? 'the request'}.` } : {}),
    route: approveRoute,
    params: { approvalId: request.id },
    submitLabel: 'Approve request',
    reasonField: 'reason',
    reasonLabel: 'Approval reason',
    fields: needsContact
      ? [{ name: 'confirmNewContact', label: `New ${request.contactType ?? 'contact'} (re-entered)`, kind: request.contactType === 'email' ? 'email' : 'text', required: true }]
      : [],
    disabledReason: rules.approveBlockedReason,
    revalidate,
  };
  const reject: DecisionSpec = {
    id: `${request.id}-reject`,
    title: rules.rejectLabel,
    route: rejectRoute,
    params: { approvalId: request.id },
    submitLabel: rules.rejectLabel,
    tone: 'destructive',
    reasonField: 'reason',
    reasonLabel: rules.rejectLabel === 'Withdraw request' ? 'Why are you withdrawing it?' : 'Why are you rejecting it?',
    disabledReason: rules.canReject ? null : request.status === 'PENDING' ? 'Only the requester or a SUPER_ADMIN other than the target can decide.' : `This request is ${request.status.toLowerCase()}.`,
    revalidate,
  };

  return (
    <article className="flex flex-col gap-gutter-md rounded-md border border-slate bg-carbon/60 p-gutter-lg">
      <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <h3 className="font-title text-title-md text-cloud">{approvalTitle(request)}</h3>
        <Badge tone={STATUS_TONES[request.status]}>{label(request.status)}</Badge>
      </header>
      <KeyValueList
        items={[
          ['Requested by', request.requestedById === viewer.userId ? `You (${request.requestedByLabel})` : request.requestedByLabel],
          ['Requested', formatDateTime(request.requestedAt)],
          ['Expires', formatDateTime(request.expiresAt)],
          ['Reason', request.reason],
          ...(request.kind === 'ACCOUNT_RECOVERY' ? ([['Evidence', evidenceSummary(request)]] as const) : []),
          ...(request.newContactMasked ? ([['New contact', request.newContactMasked]] as const) : []),
          ...(request.decidedByLabel ? ([['Decided by', `${request.decidedByLabel} · ${formatDateTime(request.decidedAt)}`]] as const) : []),
          ...(request.decisionReason ? ([['Decision reason', request.decisionReason]] as const) : []),
        ]}
      />
      {request.status === 'PENDING' ? (
        <div className="grid grid-cols-1 gap-gutter-md lg:grid-cols-2">
          <DecisionForm spec={approve} action={action} />
          <DecisionForm spec={reject} action={action} />
        </div>
      ) : null}
    </article>
  );
}

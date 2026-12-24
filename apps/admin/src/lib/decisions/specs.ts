import { PLATFORM_PERMISSIONS } from '@hunchlabs/auth';
import type { AdminRefundDetailDto, GrievanceDto, InviteCodeDto, ModerationCaseDto, PayoutDto } from '@hunchlabs/contracts';

import { formatMoney, label } from '../format';
import { checklistFor } from './checklists';
import { type DecisionSpec, hasPermission, manualRefundApprovalBlock, payoutApprovalBlock, payoutPoVerificationBlock, payoutRejectBlock, type Viewer } from './rules';

/**
 * Decision forms whose bodies are nested or conditional. Kept pure so tests can build each body
 * and parse it with the contract schema the API validates against.
 */

const CHECK_OPTIONS = [
  { value: 'PASS', label: 'Pass' },
  { value: 'FAIL', label: 'Fail' },
  { value: 'NOT_APPLICABLE', label: 'Not applicable' },
] as const;

/**
 * `POST /admin/moderation/cases/:caseId/decision`: checklist, seller message, internal reason.
 * Media is approved or rejected only (the API refuses REQUEST_CHANGES for MEDIA).
 */
export function moderationDecisionSpec(
  kase: Pick<ModerationCaseDto, 'id' | 'status' | 'subjectType' | 'checklist'>,
  revalidate: string,
  canDecide: boolean,
  seededChecklist?: ReadonlyArray<{ code: string; autoResult: string | null }> | null,
): DecisionSpec {
  const checklist = checklistFor(kase, seededChecklist);
  const closed = kase.status === 'RESOLVED' || kase.status === 'CLOSED';
  const choices = [
    { value: 'APPROVE', label: 'Approve' },
    ...(kase.subjectType === 'MEDIA' ? [] : [{ value: 'REQUEST_CHANGES', label: 'Request changes' }]),
    { value: 'REJECT', label: 'Reject', tone: 'destructive' as const },
  ];
  return {
    id: `${kase.id}-decision`,
    title: 'Decision',
    description: 'Every item needs a result. Changes and rejections must tell the seller what to fix.',
    route: 'moderation.decide',
    params: { caseId: kase.id },
    submitLabel: 'Record decision',
    choiceField: 'decision',
    choices,
    reasonField: 'internalNotesRestricted',
    reasonLabel: 'Internal reason (staff only, audit trail)',
    reasonMax: 2_000,
    fixed: Object.fromEntries(checklist.map((item, index) => [`checklist.${index}.code`, item.code])),
    fields: [
      ...checklist.map((item, index) => ({
        name: `checklist.${index}.result`,
        label: item.autoResult ? `${item.label} (automatic check: ${label(item.autoResult)})` : item.label,
        kind: 'select' as const,
        required: true,
        options: CHECK_OPTIONS,
        ...(item.autoResult ? { defaultValue: item.autoResult } : {}),
      })),
      {
        name: 'sellerVisibleNotes',
        label: 'Message to the seller',
        kind: 'textarea' as const,
        required: true,
        maxLength: 2_000,
        when: { field: 'decision', in: ['REQUEST_CHANGES', 'REJECT'] },
        hint: 'The seller sees this. Say exactly what to change.',
      },
    ],
    disabledReason: !canDecide ? 'Your role cannot decide moderation cases.' : closed ? `This case is ${kase.status.toLowerCase()}.` : null,
    revalidate,
  };
}

/**
 * `POST /admin/refunds/:refundId/manual-complete` ⬆ 🔑: records the bank transfer; the reason is
 * audited. A second Finance member then approves it (`manualRefundApproveSpec`).
 */
export function manualRefundSpec(refundId: string, amountMinor: number | null, blocked: string | null): DecisionSpec {
  return {
    id: `${refundId}-manual`,
    title: 'Record a manual refund',
    description: 'Only after the money has left the bank account. Account numbers are sent once and stored encrypted.',
    route: 'refund.manualComplete',
    params: { refundId },
    submitLabel: 'Record manual refund',
    tone: 'destructive',
    reasonField: 'reason',
    fields: [
      { name: 'destination.method', label: 'Method', kind: 'select', required: true, options: [{ value: 'UPI', label: 'UPI' }, { value: 'NEFT', label: 'NEFT' }] },
      { name: 'destination.vpa', label: 'UPI ID', kind: 'text', required: true, when: { field: 'destination.method', in: ['UPI'] } },
      { name: 'destination.accountHolderName', label: 'Account holder', kind: 'text', required: true, when: { field: 'destination.method', in: ['NEFT'] } },
      { name: 'destination.accountNumber', label: 'Account number', kind: 'text', required: true, when: { field: 'destination.method', in: ['NEFT'] } },
      { name: 'destination.ifsc', label: 'IFSC', kind: 'text', required: true, when: { field: 'destination.method', in: ['NEFT'] } },
      { name: 'amountMinor', label: 'Amount (₹)', kind: 'money', required: true, defaultValue: amountMinor ? (amountMinor / 100).toFixed(2) : '' },
      { name: 'bankReference', label: 'UTR / RRN', kind: 'text', required: true, maxLength: 40 },
      { name: 'paidAt', label: 'Paid at', kind: 'datetime', required: true },
    ],
    disabledReason: blocked,
    revalidate: `/refunds/${refundId}`,
  };
}

/** `POST /admin/payouts/:payoutId/approve` ⬆ 🔑: maker-checker; the approver confirms the net shown. */
export function payoutApproveSpec(payout: Pick<PayoutDto, 'id' | 'status' | 'requestedById' | 'netMinor'> & { poVerifiedById?: string | null }, viewer: Viewer): DecisionSpec {
  return {
    id: `${payout.id}-approve`,
    title: 'Approve release',
    description: `Releases ${formatMoney(payout.netMinor)} to the seller. You confirm the net amount shown.`,
    route: 'payout.approve',
    params: { payoutId: payout.id },
    submitLabel: `Approve ${formatMoney(payout.netMinor)}`,
    reasonField: 'note',
    fixed: { confirmNetMinor: payout.netMinor },
    disabledReason: payoutApprovalBlock(payout, viewer),
    revalidate: `/payouts/${payout.id}`,
  };
}

/** `POST /admin/payouts/:payoutId/verify-po` ⬆ 🔑: Tranche A; checks the supplier PO before anyone can approve. */
export function payoutVerifyPoSpec(payout: Pick<PayoutDto, 'id' | 'type' | 'status' | 'requestedById'>, viewer: Viewer): DecisionSpec {
  return {
    id: `${payout.id}-verify-po`,
    title: 'Verify the supplier PO',
    description: 'Check the supplier, GSTIN, amount and PO documents. A different FINANCE member approves the release afterwards.',
    route: 'payout.verifyPo',
    params: { payoutId: payout.id },
    submitLabel: 'Mark PO verified',
    reasonField: 'note',
    reasonLabel: 'What you checked',
    disabledReason: payoutPoVerificationBlock(payout, viewer),
    revalidate: `/payouts/${payout.id}`,
  };
}

/** `POST /admin/payouts/:payoutId/reject` ⬆: cancels the payout before approval; the reason is audited. */
export function payoutRejectSpec(payout: Pick<PayoutDto, 'id' | 'status'>, viewer: Viewer): DecisionSpec {
  return {
    id: `${payout.id}-reject`,
    title: 'Reject',
    description: 'Cancels this payout. Nothing is released.',
    route: 'payout.reject',
    params: { payoutId: payout.id },
    submitLabel: 'Reject payout',
    tone: 'destructive',
    reasonField: 'reason',
    disabledReason: payoutRejectBlock(payout, viewer),
    revalidate: `/payouts/${payout.id}`,
  };
}

/** `POST /admin/refunds/:refundId/manual-approve` ⬆ 🔑: the checker confirms the recorded transfer; the refund is then booked. */
export function manualRefundApproveSpec(refund: Pick<AdminRefundDetailDto, 'id' | 'status' | 'manualPayment'>, viewer: Viewer): DecisionSpec {
  return {
    id: `${refund.id}-manual-approve`,
    title: 'Approve the manual refund',
    description: 'Confirm the UTR against the bank statement. Approving books the refund and tells the buyer.',
    route: 'refund.manualApprove',
    params: { refundId: refund.id },
    submitLabel: 'Approve manual refund',
    reasonField: 'note',
    reasonLabel: 'What you checked',
    disabledReason: manualRefundApprovalBlock(refund, viewer),
    revalidate: `/refunds/${refund.id}`,
  };
}

/** `POST /admin/grievances/:grievanceId/resolve`: the resolution text is the reason. */
export function grievanceResolveSpec(grievance: Pick<GrievanceDto, 'id' | 'resolvedAt'>, blocked: string | null, resolvedLabel: (iso: string) => string): DecisionSpec {
  return {
    id: `${grievance.id}-resolve`,
    title: 'Resolve',
    description: 'A refund remedy creates a refund for the buyer.',
    route: 'grievance.resolve',
    params: { grievanceId: grievance.id },
    submitLabel: 'Resolve grievance',
    choiceField: 'remedy',
    choices: [
      { value: 'NONE', label: 'No remedy' },
      { value: 'REFUND_FULL', label: 'Full refund' },
      { value: 'REFUND_PARTIAL', label: 'Partial refund' },
      { value: 'REPLACEMENT', label: 'Replacement' },
      { value: 'OTHER', label: 'Other' },
    ],
    reasonField: 'resolution',
    reasonLabel: 'Resolution (shared with the buyer)',
    reasonMax: 2_000,
    fields: [{ name: 'refundAmountMinor', label: 'Refund amount (₹)', kind: 'money', required: true, when: { field: 'remedy', in: ['REFUND_PARTIAL'] } }],
    disabledReason: blocked ?? (grievance.resolvedAt ? `Resolved ${resolvedLabel(grievance.resolvedAt)}.` : null),
    revalidate: `/grievances/${grievance.id}`,
  };
}

/** `POST /admin/users/:userId/recovery-requests` ⬆: step 1 of the contact replacement. */
export function recoveryRequestSpec(userId: string, self: boolean): DecisionSpec {
  return {
    id: 'recovery',
    title: 'Support-assisted recovery: new contact',
    description: 'Step 1 of 2. A different SUPER_ADMIN re-enters the contact and approves. Check all three proofs first.',
    route: 'user.recoveryRequest',
    params: { userId },
    submitLabel: 'Request recovery',
    reasonField: 'reason',
    fields: [
      { name: 'contactType', label: 'Contact to replace', kind: 'select', required: true, options: [{ value: 'phone', label: 'Mobile number' }, { value: 'email', label: 'E-mail' }] },
      { name: 'newContact', label: 'New contact', kind: 'text', required: true, maxLength: 320 },
      { name: 'evidence.preorderNumberMatched', label: 'A pre-order number matched', kind: 'checkbox', required: true },
      { name: 'evidence.paymentUtrLast6Matched', label: 'Last 6 digits of a payment UTR matched', kind: 'checkbox', required: true },
      { name: 'evidence.deliveryPincodeMatched', label: 'A delivery pincode matched', kind: 'checkbox', required: true },
      { name: 'evidence.notes', label: 'Notes (ticket, channel; no raw PII)', kind: 'text', maxLength: 500 },
    ],
    disabledReason: self ? 'You cannot recover your own account.' : null,
    revalidate: `/users/${userId}`,
  };
}

/** `POST /admin/users/:userId/mfa-reset-requests` ⬆: lost authenticator, approved by a second SUPER_ADMIN. */
export function mfaResetRequestSpec(userId: string, isStaffTarget: boolean, self: boolean): DecisionSpec {
  return {
    id: 'mfa-reset',
    title: 'Reset authenticator (lost device)',
    description: isStaffTarget
      ? 'Staff account: a second SUPER_ADMIN must approve. Approval removes every factor and signs the account out; they enrol again at next sign-in.'
      : 'A SUPER_ADMIN approves. Approval removes every factor; the seller payout cooling-off applies.',
    route: 'user.mfaResetRequest',
    params: { userId },
    submitLabel: 'Request reset',
    tone: 'destructive',
    reasonField: 'reason',
    fields: [
      {
        name: 'evidence.method',
        label: 'How you confirmed identity',
        kind: 'select',
        required: true,
        options: [
          { value: 'VIDEO_CALL', label: 'Video call' },
          { value: 'IN_PERSON', label: 'In person' },
          { value: 'CALLBACK_REGISTERED_CONTACT', label: 'Call-back to the registered contact' },
        ],
      },
      { name: 'evidence.identityConfirmed', label: 'I confirmed this is the account holder', kind: 'checkbox', required: true },
      { name: 'evidence.notes', label: 'Notes (ticket, channel; no raw PII)', kind: 'text', maxLength: 500 },
    ],
    disabledReason: self ? 'You cannot reset your own authenticator.' : null,
    revalidate: `/users/${userId}`,
  };
}

// ---------- Pilot gating (growth): invite codes and waitlist cohorts ----------

const ROLE_OPTIONS = [
  { value: 'SELLER', label: 'Seller' },
  { value: 'BUYER', label: 'Buyer' },
] as const;

function sellerManageBlock(viewer: Viewer): string | null {
  return hasPermission(viewer, PLATFORM_PERMISSIONS.SELLER_MANAGE) ? null : 'Your role cannot manage pilot invitations.';
}

/** `POST /admin/invite-codes`: free-standing codes for a cohort (incubators, partners). The new codes are shown once created. */
export function inviteCodesCreateSpec(viewer: Viewer): DecisionSpec {
  return {
    id: 'invite-codes-create',
    title: 'Create invite codes',
    description: 'Each code lets one business (or up to “max uses”) create a seller workspace during the pilot.',
    route: 'inviteCode.create',
    params: {},
    submitLabel: 'Create codes',
    reasonField: null,
    fields: [
      { name: 'role', label: 'For', kind: 'select', required: true, options: ROLE_OPTIONS, defaultValue: 'SELLER' },
      { name: 'cohort', label: 'Cohort', kind: 'text', required: true, maxLength: 64, hint: 'Lowercase letters, digits and hyphens, e.g. blr-incubator-jan.' },
      { name: 'count', label: 'How many codes', kind: 'integer', required: true, min: 1, max: 200, defaultValue: '1' },
      { name: 'maxUses', label: 'Uses per code', kind: 'integer', required: true, min: 1, max: 1000, defaultValue: '1' },
      { name: 'expiresInDays', label: 'Expires after (days)', kind: 'integer', required: true, min: 1, max: 90, defaultValue: '14' },
    ],
    disabledReason: sellerManageBlock(viewer),
    revalidate: '/growth',
  };
}

/** `POST /admin/invite-codes/:inviteCodeId/disable`: stops further redemptions; existing workspaces are unaffected. */
export function inviteCodeDisableSpec(code: Pick<InviteCodeDto, 'id' | 'code' | 'disabledAt'>, viewer: Viewer): DecisionSpec {
  return {
    id: `${code.id}-disable`,
    title: `Disable ${code.code}`,
    route: 'inviteCode.disable',
    params: { inviteCodeId: code.id },
    submitLabel: 'Disable code',
    tone: 'destructive',
    reasonField: null,
    disabledReason: sellerManageBlock(viewer) ?? (code.disabledAt ? 'This code is already disabled.' : null),
    revalidate: '/growth',
  };
}

/** `POST /admin/waitlist/invitations`: invites the top `limit` waiting entries by score, one code each. */
export function waitlistInviteCohortSpec(viewer: Viewer): DecisionSpec {
  return {
    id: 'waitlist-invite-cohort',
    title: 'Invite from the waitlist',
    description: 'Invites the highest-scoring waiting entries. Each gets a single-use code.',
    route: 'waitlist.inviteCohort',
    params: {},
    submitLabel: 'Invite cohort',
    reasonField: null,
    fields: [
      { name: 'role', label: 'Waitlist', kind: 'select', required: true, options: ROLE_OPTIONS, defaultValue: 'SELLER' },
      { name: 'cohort', label: 'Cohort', kind: 'text', required: true, maxLength: 64, hint: 'Lowercase letters, digits and hyphens.' },
      { name: 'limit', label: 'How many to invite', kind: 'integer', required: true, min: 1, max: 100, defaultValue: '10' },
      { name: 'expiresInDays', label: 'Codes expire after (days)', kind: 'integer', required: true, min: 1, max: 90, defaultValue: '14' },
    ],
    disabledReason: sellerManageBlock(viewer),
    revalidate: '/growth',
  };
}

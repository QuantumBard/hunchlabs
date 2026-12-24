import { PLATFORM_PERMISSIONS, type PlatformPermission } from '@hunchlabs/auth';
import type { AdminRefundDetailDto, PayoutDto, PlatformRole, StaffApprovalRequestDto } from '@hunchlabs/contracts';

import type { AdminActionRoute } from '../actions/routes';

/**
 * Declarative decision forms (server pages describe them, the client form renders them) and the
 * maker-checker UI rules. Pure, so tests pin: every decision needs a reason, conditional fields,
 * body shape, and who may approve what. The API enforces the same rules again.
 */

export const DEFAULT_REASON_MIN = 10;

export type FieldKind = 'text' | 'textarea' | 'money' | 'select' | 'checkbox' | 'datetime' | 'email' | 'integer';

export interface DecisionField {
  /** Dotted body path, e.g. `destination.vpa`. */
  name: string;
  label: string;
  kind: FieldKind;
  required?: boolean;
  /** Only shown and required while the choice (or another select) has one of these values. */
  when?: { field: string; in: readonly string[] };
  options?: ReadonlyArray<{ value: string; label: string }>;
  hint?: string;
  maxLength?: number;
  /** Inclusive bounds for `integer` fields. */
  min?: number;
  max?: number;
  defaultValue?: string;
}

export interface DecisionChoice {
  value: string;
  label: string;
  tone?: 'primary' | 'secondary' | 'destructive';
}

export interface DecisionSpec {
  id: string;
  title: string;
  description?: string;
  route: AdminActionRoute;
  params: Readonly<Record<string, string>>;
  submitLabel: string;
  tone?: 'primary' | 'destructive';
  /** Radio choice written to `choiceField` (e.g. APPROVE / REQUEST_CHANGES / REJECT). */
  choiceField?: string;
  choices?: readonly DecisionChoice[];
  /** Body field that carries the reason; null = the contract has none (sent nowhere, flagged). */
  reasonField: string | null;
  reasonLabel?: string;
  reasonMin?: number;
  reasonMax?: number;
  fields?: readonly DecisionField[];
  /** Constant body values (e.g. `confirm: true`, `confirmNetMinor`). */
  fixed?: Readonly<Record<string, unknown>>;
  /** Maker-checker / state rule result: when set the form is shown read-only with this note. */
  disabledReason?: string | null;
  /** Page path to revalidate after success. */
  revalidate: string;
}

export type DecisionValues = Readonly<Record<string, string | boolean | undefined>>;

export function fieldVisible(field: DecisionField, values: DecisionValues): boolean {
  if (!field.when) return true;
  const current = values[field.when.field];
  return typeof current === 'string' && field.when.in.includes(current);
}

export function reasonError(reason: string | undefined, min = DEFAULT_REASON_MIN, max = 500): string | null {
  const trimmed = (reason ?? '').trim();
  if (trimmed.length === 0) return 'A reason is required for every decision.';
  if (trimmed.length < min) return `Give at least ${min} characters so the audit trail explains the decision.`;
  if (trimmed.length > max) return `Keep the reason under ${max} characters.`;
  return null;
}

/** Field errors keyed by field name (`reason`, `choice`, or the field's `name`). Empty = valid. */
export function validateDecision(spec: DecisionSpec, values: DecisionValues): Record<string, string> {
  const errors: Record<string, string> = {};
  if (spec.disabledReason) errors['form'] = spec.disabledReason;
  if (spec.choices && spec.choices.length > 0) {
    const choice = values['choice'];
    if (typeof choice !== 'string' || !spec.choices.some((option) => option.value === choice)) errors['choice'] = 'Pick a decision.';
  }
  const reason = reasonError(values['reason'] as string | undefined, spec.reasonMin ?? DEFAULT_REASON_MIN, spec.reasonMax ?? 500);
  if (reason) errors['reason'] = reason;
  for (const field of spec.fields ?? []) {
    if (!fieldVisible(field, choiceAware(values, spec))) continue;
    const value = values[field.name];
    if (field.required) {
      const empty = field.kind === 'checkbox' ? value !== true : typeof value !== 'string' || value.trim() === '';
      if (empty) {
        errors[field.name] = field.kind === 'checkbox' ? 'Confirm this to continue.' : `${field.label} is required.`;
        continue;
      }
    }
    if (field.kind === 'integer' && typeof value === 'string' && value.trim() !== '') {
      const error = integerError(value, field);
      if (error) errors[field.name] = error;
    }
    if (field.kind === 'money' && typeof value === 'string' && value.trim() !== '' && rupeesToMinor(value) === null) {
      errors[field.name] = 'Enter an amount in rupees, e.g. 1499 or 1499.50.';
    }
  }
  return errors;
}

/** `choice` is addressable from `when` as the spec's `choiceField`. */
function choiceAware(values: DecisionValues, spec: DecisionSpec): DecisionValues {
  return spec.choiceField ? { ...values, [spec.choiceField]: values['choice'] } : values;
}

export function rupeesToMinor(input: string): number | null {
  const cleaned = input.replace(/[₹,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [rupees, paise = ''] = cleaned.split('.');
  const minor = Number(rupees) * 100 + Number(paise.padEnd(2, '0'));
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

/** Dotted paths; numeric segments create arrays (`checklist.0.result`). */
function setPath(target: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split('.');
  let cursor: Record<string, unknown> = target;
  parts.slice(0, -1).forEach((part, index) => {
    const next = cursor[part];
    if (!next || typeof next !== 'object') cursor[part] = /^\d+$/.test(parts[index + 1] as string) ? [] : {};
    cursor = cursor[part] as Record<string, unknown>;
  });
  cursor[parts[parts.length - 1] as string] = value;
}

/** Request body from the form values (call after `validateDecision` returned no errors). */
/** Whole numbers only (no signs, decimals or separators), within the field's bounds. */
export function integerError(value: string, field: Pick<DecisionField, 'min' | 'max'>): string | null {
  if (!/^\d{1,9}$/.test(value.trim())) return 'Enter a whole number.';
  const number = Number.parseInt(value.trim(), 10);
  if (field.min !== undefined && number < field.min) return `At least ${field.min}.`;
  if (field.max !== undefined && number > field.max) return `At most ${field.max}.`;
  return null;
}

export function buildDecisionBody(spec: DecisionSpec, values: DecisionValues): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(spec.fixed ?? {})) setPath(body, key, value);
  if (spec.choiceField && typeof values['choice'] === 'string') setPath(body, spec.choiceField, values['choice']);
  if (spec.reasonField) setPath(body, spec.reasonField, String(values['reason'] ?? '').trim());
  const aware = choiceAware(values, spec);
  for (const field of spec.fields ?? []) {
    if (!fieldVisible(field, aware)) continue;
    const value = values[field.name];
    if (field.kind === 'checkbox') {
      setPath(body, field.name, value === true);
      continue;
    }
    if (typeof value !== 'string' || value.trim() === '') continue;
    if (field.kind === 'money') setPath(body, field.name, rupeesToMinor(value));
    else if (field.kind === 'integer') setPath(body, field.name, Number.parseInt(value.trim(), 10));
    else if (field.kind === 'datetime') setPath(body, field.name, new Date(value).toISOString());
    else setPath(body, field.name, value.trim());
  }
  return body;
}

// ---------- Maker-checker UI rules ----------

export interface Viewer {
  userId: string;
  roles: readonly PlatformRole[];
  permissions: readonly string[];
}

export interface ApprovalActions {
  canApprove: boolean;
  approveBlockedReason: string | null;
  canReject: boolean;
  /** The requester withdraws (CANCELLED); anyone else rejects. */
  rejectLabel: 'Withdraw request' | 'Reject';
}

/** Mirrors the API: approver ≠ requester ≠ target; recovery and SUPER_ADMIN grants need a SUPER_ADMIN. */
export function approvalActions(request: Pick<StaffApprovalRequestDto, 'kind' | 'status' | 'requestedById' | 'targetUserId'>, viewer: Viewer): ApprovalActions {
  const pending = request.status === 'PENDING';
  const isRequester = request.requestedById === viewer.userId;
  const isTarget = request.targetUserId === viewer.userId;
  const isSuperAdmin = viewer.roles.includes('SUPER_ADMIN');
  let approveBlockedReason: string | null = null;
  if (!pending) approveBlockedReason = `This request is ${request.status.toLowerCase()}.`;
  else if (isRequester) approveBlockedReason = 'You raised this request. A different SUPER_ADMIN must approve it.';
  else if (isTarget) approveBlockedReason = 'This request is about your own account. Another SUPER_ADMIN must decide.';
  else if (!isSuperAdmin) approveBlockedReason = 'Only a SUPER_ADMIN can approve this request.';
  const canReject = pending && !isTarget && (isRequester || isSuperAdmin);
  return { canApprove: approveBlockedReason === null, approveBlockedReason, canReject, rejectLabel: isRequester ? 'Withdraw request' : 'Reject' };
}

export function hasPermission(viewer: Pick<Viewer, 'permissions'>, permission: PlatformPermission): boolean {
  return viewer.permissions.includes(permission);
}

/** Payout release (Plan 02 §11.6): FINANCE only, approver ≠ requester, only while awaiting approval. */
const statusText = (status: string) => status.toLowerCase().replace(/_/g, ' ');

export function payoutApprovalBlock(payout: Pick<PayoutDto, 'status' | 'requestedById'> & { poVerifiedById?: string | null }, viewer: Viewer): string | null {
  if (!hasPermission(viewer, PLATFORM_PERMISSIONS.PAYOUT_APPROVE)) return 'Only FINANCE can approve payouts.';
  if (payout.status !== 'AWAITING_APPROVAL') return `This payout is ${statusText(payout.status)}.`;
  if (payout.requestedById === viewer.userId) return 'You requested this payout. Another FINANCE approver must release it.';
  if (payout.poVerifiedById && payout.poVerifiedById === viewer.userId) return 'You verified the supplier PO. A third FINANCE member must approve the release.';
  return null;
}

/** Tranche A only: the supplier PO is verified by someone other than the requester, before approval. */
export function payoutPoVerificationBlock(payout: Pick<PayoutDto, 'type' | 'status' | 'requestedById'>, viewer: Viewer): string | null {
  if (!hasPermission(viewer, PLATFORM_PERMISSIONS.PAYOUT_APPROVE)) return 'Only FINANCE can verify supplier POs.';
  if (payout.type !== 'PRODUCTION_ADVANCE') return 'Only production advances have a supplier PO.';
  if (payout.status === 'AWAITING_APPROVAL') return 'The supplier PO is verified.';
  if (payout.status !== 'SCHEDULED') return `This payout is ${statusText(payout.status)}.`;
  if (payout.requestedById === viewer.userId) return 'You requested this payout. Another FINANCE member must verify the PO.';
  return null;
}

/** A payout can be rejected until it is approved (SCHEDULED / AWAITING_APPROVAL → CANCELLED). */
export function payoutRejectBlock(payout: Pick<PayoutDto, 'status'>, viewer: Viewer): string | null {
  if (!hasPermission(viewer, PLATFORM_PERMISSIONS.PAYOUT_APPROVE)) return 'Only FINANCE can reject payouts.';
  if (payout.status !== 'SCHEDULED' && payout.status !== 'AWAITING_APPROVAL') return `This payout is ${statusText(payout.status)}; it can no longer be rejected.`;
  return null;
}

/** Recording a manual refund: once per refund, then a second Finance member approves it. */
export function manualRefundRecordBlock(refund: Pick<AdminRefundDetailDto, 'status' | 'manualPayment'>, viewer: Viewer): string | null {
  if (!hasPermission(viewer, PLATFORM_PERMISSIONS.REFUND_EXECUTE)) return 'Only FINANCE executes refunds.';
  if (refund.status !== 'MANUAL_REQUIRED') return `This refund is ${statusText(refund.status)}.`;
  if (refund.manualPayment) return 'A manual payment is already recorded. A second FINANCE member must approve it.';
  return null;
}

/** Checker step: never the member who recorded the payment. */
export function manualRefundApprovalBlock(refund: Pick<AdminRefundDetailDto, 'status' | 'manualPayment'>, viewer: Viewer): string | null {
  if (!hasPermission(viewer, PLATFORM_PERMISSIONS.REFUND_EXECUTE)) return 'Only FINANCE executes refunds.';
  if (refund.status !== 'MANUAL_REQUIRED') return `This refund is ${statusText(refund.status)}.`;
  if (!refund.manualPayment) return 'Record the manual payment first.';
  if (refund.manualPayment.recordedById === viewer.userId) return 'You recorded this payment. Another FINANCE member must approve it.';
  return null;
}

export function requesterLabel(requestedById: string | null, viewer: Pick<Viewer, 'userId'>, labels: ReadonlyMap<string, string> = new Map()): string {
  if (!requestedById) return 'System (scheduled)';
  if (requestedById === viewer.userId) return 'You';
  return labels.get(requestedById) ?? `Staff ${requestedById.slice(0, 8)}`;
}

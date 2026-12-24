import type { RecoveryType, StaffApprovalRequestDto } from '@hunchlabs/contracts';
import { HttpStatus } from '@nestjs/common';

import { ApiException } from '../../../common/errors/api.exception';
import { type DecisionRefusal, effectiveStatus } from '../domain/maker-checker';
import type { ApprovalRecord } from '../infrastructure/approval.store';

export function toApprovalDto(record: ApprovalRecord, labels: Map<string, string>, now: Date): StaffApprovalRequestDto {
  // Only the requester can cancel; the row stores no decider for that case (DB CHECK).
  const decidedById = record.decidedById ?? (record.status === 'CANCELLED' ? record.requestedById : null);
  return {
    id: record.id,
    kind: record.kind,
    status: effectiveStatus(record.status, record.expiresAt, now),
    targetUserId: record.targetUserId,
    targetLabel: labels.get(record.targetUserId) ?? `User ${record.targetUserId.slice(0, 8)}`,
    role: record.payload.role ?? null,
    recoveryType: recoveryTypeOf(record),
    contactType: record.payload.contactType ?? null,
    newContactMasked: record.payload.contactMasked ?? null,
    evidence: record.payload.evidence ?? null,
    reason: record.reason,
    requestedById: record.requestedById,
    requestedByLabel: labels.get(record.requestedById) ?? 'Unknown',
    requestedAt: record.requestedAt.toISOString(),
    expiresAt: record.expiresAt.toISOString(),
    decidedById,
    decidedByLabel: decidedById ? (labels.get(decidedById) ?? 'Unknown') : null,
    decidedAt: record.decidedAt?.toISOString() ?? null,
    decisionReason: record.decisionReason,
  };
}

/** ACCOUNT_RECOVERY rows written before MFA resets existed are contact changes. */
export function recoveryTypeOf(record: Pick<ApprovalRecord, 'kind' | 'payload'>): RecoveryType | null {
  if (record.kind !== 'ACCOUNT_RECOVERY') return null;
  return record.payload.recoveryType ?? 'CONTACT_CHANGE';
}

export function labelIds(records: readonly ApprovalRecord[]): string[] {
  return records.flatMap((record) => [record.targetUserId, record.requestedById, record.decidedById ?? '']).filter(Boolean);
}

const REFUSAL_STATUS: Record<DecisionRefusal['code'], HttpStatus> = {
  MAKER_CHECKER_VIOLATION: HttpStatus.FORBIDDEN,
  PERMISSION_DENIED: HttpStatus.FORBIDDEN,
  INVALID_STATE_TRANSITION: HttpStatus.CONFLICT,
};

export function refusalException(refusal: DecisionRefusal): ApiException {
  return new ApiException(REFUSAL_STATUS[refusal.code], refusal.code, refusal.message);
}

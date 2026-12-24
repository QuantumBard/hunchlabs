import { HttpStatus, Injectable } from '@nestjs/common';
import type {
  MfaResetEvidence,
  PlatformRole,
  RecoveryContactType,
  RecoveryEvidence,
  RecoveryType,
  StaffApprovalKind,
  StaffApprovalStatus,
} from '@hunchlabs/contracts';
import type { Prisma, StaffApprovalRequest } from '@hunchlabs/database';

import { ApiException } from '../../../common/errors/api.exception';
import { AuditService } from '../../../infrastructure/platform/audit.service';
import type { PrismaTx } from '../../../infrastructure/prisma/prisma.service';
import { ADMIN_AUDIT_ACTIONS, APPROVAL_RESOURCE_TYPE } from '../admin-identity.constants';

export interface ApprovalPayload {
  role?: PlatformRole;
  /** ACCOUNT_RECOVERY: absent on rows written before MFA resets existed (= CONTACT_CHANGE). */
  recoveryType?: RecoveryType;
  contactType?: RecoveryContactType;
  /** Keyed HMAC of the normalised new contact (PiiHasher); the raw value is never stored. */
  contactHash?: string;
  contactMasked?: string;
  evidence?: RecoveryEvidence | MfaResetEvidence;
}

export interface ApprovalRecord {
  id: string;
  kind: StaffApprovalKind;
  /** Stored status; a PENDING row past `expiresAt` reads as EXPIRED (`effectiveStatus`). */
  status: StaffApprovalStatus;
  targetUserId: string;
  payload: ApprovalPayload;
  reason: string;
  requestedById: string;
  requestedAt: Date;
  expiresAt: Date;
  decidedById: string | null;
  decidedAt: Date | null;
  decisionReason: string | null;
}

export interface CreateApprovalInput {
  kind: StaffApprovalKind;
  targetUserId: string;
  payload: ApprovalPayload;
  reason: string;
  requestedById: string;
  expiresAt: Date;
  requestId: string;
}

export interface DecideApprovalInput {
  status: Extract<StaffApprovalStatus, 'APPROVED' | 'REJECTED' | 'CANCELLED'>;
  decidedById: string;
  reason: string;
  requestId: string;
}

export interface ApprovalListFilter {
  kind?: StaffApprovalKind | undefined;
  status?: StaffApprovalStatus | undefined;
  targetUserId?: string | undefined;
  limit: number;
  cursor?: string | undefined;
}

/**
 * Maker-checker requests (`staff_approval_requests`). Every transition also writes an
 * `audit_logs` row (resourceType `StaffApprovalRequest`) in the same transaction, so decision
 * trails read from one place. DB guarantees: decider ≠ requester (CHECK), one PENDING request
 * per (kind, target) (partial unique), decided_at set iff status ≠ PENDING (CHECK).
 */
export interface StaffApprovalStore {
  /** 409 CONFLICT when a PENDING request for the same (kind, target) exists. */
  create(tx: PrismaTx, input: CreateApprovalInput): Promise<ApprovalRecord>;
  get(db: PrismaTx, id: string): Promise<ApprovalRecord | null>;
  /** Row-locks the request (`FOR UPDATE`) for the rest of the transaction. */
  getForUpdate(tx: PrismaTx, id: string): Promise<ApprovalRecord | null>;
  list(db: PrismaTx, filter: ApprovalListFilter, now: Date): Promise<{ records: ApprovalRecord[]; nextCursor: string | null }>;
  /** Moves a PENDING request to a final status (409 when it is no longer PENDING). */
  decide(tx: PrismaTx, record: ApprovalRecord, input: DecideApprovalInput): Promise<ApprovalRecord>;
  /** Marks PENDING requests past `expiresAt` as EXPIRED (frees the one-pending slot). */
  expireStale(tx: PrismaTx, filter: { kind: StaffApprovalKind; targetUserId: string }, now: Date, requestId: string): Promise<number>;
  /** Transaction-scoped advisory lock (released at commit/rollback). */
  lock(tx: PrismaTx, key: string): Promise<void>;
}

const DECISION_ACTIONS: Record<DecideApprovalInput['status'], string> = {
  APPROVED: ADMIN_AUDIT_ACTIONS.APPROVAL_APPROVED,
  REJECTED: ADMIN_AUDIT_ACTIONS.APPROVAL_REJECTED,
  CANCELLED: ADMIN_AUDIT_ACTIONS.APPROVAL_CANCELLED,
};

type ApprovalRow = StaffApprovalRequest;

function toRecord(row: ApprovalRow): ApprovalRecord {
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    targetUserId: row.targetUserId,
    payload: (row.payload ?? {}) as ApprovalPayload,
    reason: row.reason,
    requestedById: row.requestedById,
    requestedAt: row.requestedAt,
    expiresAt: row.expiresAt,
    decidedById: row.decidedById,
    decidedAt: row.decidedAt,
    decisionReason: row.decisionReason,
  };
}

/** Audit metadata for a request: the payload without the contact hash. */
function auditPayload(payload: ApprovalPayload): Record<string, unknown> {
  const { contactHash: _hash, ...rest } = payload;
  return rest as Record<string, unknown>;
}

export function statusWhere(status: StaffApprovalStatus | undefined, now: Date): Prisma.StaffApprovalRequestWhereInput {
  if (!status) return {};
  if (status === 'PENDING') return { status: 'PENDING', expiresAt: { gt: now } };
  if (status === 'EXPIRED') return { OR: [{ status: 'EXPIRED' }, { status: 'PENDING', expiresAt: { lte: now } }] };
  return { status };
}

const isUniqueViolation = (error: unknown) => (error as { code?: string } | null)?.code === 'P2002';

@Injectable()
export class PrismaStaffApprovalStore implements StaffApprovalStore {
  constructor(private readonly audit: AuditService) {}

  async create(tx: PrismaTx, input: CreateApprovalInput): Promise<ApprovalRecord> {
    let row: ApprovalRow;
    try {
      row = await tx.staffApprovalRequest.create({
        data: {
          kind: input.kind,
          targetUserId: input.targetUserId,
          payload: input.payload as Prisma.InputJsonValue,
          reason: input.reason,
          requestedById: input.requestedById,
          expiresAt: input.expiresAt,
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ApiException(HttpStatus.CONFLICT, 'CONFLICT', 'A request of this kind for this person is already waiting for approval.');
      }
      throw error;
    }
    await this.audit.record(tx, {
      actorId: input.requestedById,
      actorType: 'STAFF',
      organisationId: null,
      action: ADMIN_AUDIT_ACTIONS.APPROVAL_REQUESTED,
      resourceType: APPROVAL_RESOURCE_TYPE,
      resourceId: row.id,
      requestId: input.requestId,
      reason: input.reason,
      metadata: { kind: input.kind, targetUserId: input.targetUserId, expiresAt: input.expiresAt.toISOString(), ...auditPayload(input.payload) },
    });
    return toRecord(row);
  }

  async get(db: PrismaTx, id: string): Promise<ApprovalRecord | null> {
    const row = await db.staffApprovalRequest.findUnique({ where: { id } });
    return row ? toRecord(row) : null;
  }

  async getForUpdate(tx: PrismaTx, id: string): Promise<ApprovalRecord | null> {
    await tx.$queryRaw`SELECT id FROM public.staff_approval_requests WHERE id = ${id}::uuid FOR UPDATE`;
    return this.get(tx, id);
  }

  async list(db: PrismaTx, filter: ApprovalListFilter, now: Date): Promise<{ records: ApprovalRecord[]; nextCursor: string | null }> {
    const rows = await db.staffApprovalRequest.findMany({
      where: {
        ...(filter.kind ? { kind: filter.kind } : {}),
        ...(filter.targetUserId ? { targetUserId: filter.targetUserId } : {}),
        ...statusWhere(filter.status, now),
      },
      orderBy: [{ requestedAt: 'desc' }, { id: 'desc' }],
      take: filter.limit + 1,
      ...(filter.cursor ? { cursor: { id: filter.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > filter.limit;
    const page = rows.slice(0, filter.limit).map(toRecord);
    return { records: page, nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null };
  }

  async decide(tx: PrismaTx, record: ApprovalRecord, input: DecideApprovalInput): Promise<ApprovalRecord> {
    const decidedAt = new Date();
    // A requester withdrawing their own request: the CHECK keeps decided_by ≠ requested_by, so the
    // row stores no decider (the audit row names the actor).
    const decidedById = input.status === 'CANCELLED' && input.decidedById === record.requestedById ? null : input.decidedById;
    const { count } = await tx.staffApprovalRequest.updateMany({
      where: { id: record.id, status: 'PENDING' },
      data: { status: input.status, decidedById, decidedAt, decisionReason: input.reason },
    });
    if (count !== 1) {
      throw new ApiException(HttpStatus.CONFLICT, 'INVALID_STATE_TRANSITION', 'This request was decided by someone else in the meantime.');
    }
    await this.audit.record(tx, {
      actorId: input.decidedById,
      actorType: 'STAFF',
      organisationId: null,
      action: DECISION_ACTIONS[input.status],
      resourceType: APPROVAL_RESOURCE_TYPE,
      resourceId: record.id,
      requestId: input.requestId,
      reason: input.reason,
      metadata: { kind: record.kind, targetUserId: record.targetUserId, requestedById: record.requestedById },
    });
    return { ...record, status: input.status, decidedById, decidedAt, decisionReason: input.reason };
  }

  async expireStale(tx: PrismaTx, filter: { kind: StaffApprovalKind; targetUserId: string }, now: Date, requestId: string): Promise<number> {
    const stale = await tx.staffApprovalRequest.findMany({
      where: { kind: filter.kind, targetUserId: filter.targetUserId, status: 'PENDING', expiresAt: { lte: now } },
      select: { id: true },
    });
    for (const { id } of stale) {
      const { count } = await tx.staffApprovalRequest.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'EXPIRED', decidedAt: now } });
      if (count === 1) {
        await this.audit.record(tx, {
          actorId: null,
          actorType: 'SYSTEM',
          organisationId: null,
          action: ADMIN_AUDIT_ACTIONS.APPROVAL_EXPIRED,
          resourceType: APPROVAL_RESOURCE_TYPE,
          resourceId: id,
          requestId,
          metadata: { kind: filter.kind, targetUserId: filter.targetUserId },
        });
      }
    }
    return stale.length;
  }

  async lock(tx: PrismaTx, key: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`staff-approval:${key}`}))`;
  }
}

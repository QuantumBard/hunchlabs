import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { type AuthenticatedActor, PLATFORM_PERMISSIONS } from '@hunchlabs/auth';
import {
  type ApproveRecoveryRequestInput,
  type CreateMfaResetRequestInput,
  type CreateRecoveryRequestInput,
  type DecideStaffApprovalInput,
  normaliseEmail,
  normaliseIndianMobile,
  type PageInfo,
  type RecoveryContactType,
  STAFF_APPROVAL_TTL_HOURS,
  type StaffApprovalListQuery,
  type StaffApprovalRequestDto,
} from '@hunchlabs/contracts';

import { ApiException, notFound } from '../../../common/errors/api.exception';
import { AuditService } from '../../../infrastructure/platform/audit.service';
import { OutboxService } from '../../../infrastructure/platform/outbox.service';
import { PiiHasher } from '../../../infrastructure/platform/pii-hasher.service';
import { PrismaService, type PrismaTx } from '../../../infrastructure/prisma/prisma.service';
import { ADMIN_AUDIT_ACTIONS, AUTH_ADMIN_PORT, STAFF_APPROVAL_STORE, USER_RESOURCE_TYPE } from '../admin-identity.constants';
import { approvalRefusal, effectiveStatus, rejectionOutcome } from '../domain/maker-checker';
import { maskContact } from '../domain/masking';
import type { AuthAdminPort } from '../infrastructure/auth-admin.port';
import type { ApprovalRecord, StaffApprovalStore } from '../infrastructure/approval.store';
import { labelIds, recoveryTypeOf, refusalException, toApprovalDto } from './approval-view';
import { StaffDirectory } from './staff-directory.service';

/** Canonical form stored on `users` (and hashed for the request). */
export function normaliseRecoveryContact(type: RecoveryContactType, value: string): string {
  return type === 'phone' ? (normaliseIndianMobile(value) ?? value.replace(/[\s\-().]/g, '')) : normaliseEmail(value);
}

const contactLinked = () =>
  new ApiException(HttpStatus.CONFLICT, 'CONTACT_ALREADY_LINKED', 'This contact is already linked to another HunchLabs account.');

/**
 * Support-assisted recovery (maker-checker, a different SUPER_ADMIN approves):
 * - Lost phone or e-mail (Plan 01 §4.1): SUPPORT (or a SUPER_ADMIN) records the ownership proof
 *   and the new contact; the approver re-enters the contact. Approval replaces it in Supabase Auth
 *   and in `users`.
 * - Lost authenticator (§7.1): the identity check is recorded and approval deletes every MFA factor,
 *   so the next sign-in enrols again. Staff targets need a SUPER_ADMIN requester (`admin.staff:manage`).
 * Both then sign the account out everywhere.
 */
@Injectable()
export class RecoveryService {
  private readonly logger = new Logger('RecoveryService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly hasher: PiiHasher,
    private readonly directory: StaffDirectory,
    @Inject(STAFF_APPROVAL_STORE) private readonly approvals: StaffApprovalStore,
    @Inject(AUTH_ADMIN_PORT) private readonly authAdmin: AuthAdminPort,
  ) {}

  async create(actor: AuthenticatedActor, userId: string, input: CreateRecoveryRequestInput, requestId: string): Promise<StaffApprovalRequestDto> {
    if (userId === actor.userId) {
      throw new ApiException(HttpStatus.FORBIDDEN, 'MAKER_CHECKER_VIOLATION', 'You cannot open a recovery request for your own account.');
    }
    const contact = normaliseRecoveryContact(input.contactType, input.newContact);
    const record = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { status: true, emailNormalized: true, phoneE164: true, platformRoles: { where: { revokedAt: null }, select: { id: true } } },
      });
      if (!user) throw notFound('No user with that id.');
      if (user.status === 'DELETED') {
        throw new ApiException(HttpStatus.CONFLICT, 'INVALID_STATE_TRANSITION', 'A deleted account cannot be recovered.');
      }
      if (user.platformRoles.length > 0) {
        throw new ApiException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'SEMANTIC_VALIDATION_ERROR',
          'Staff accounts are recovered by a SUPER_ADMIN authenticator reset, not by contact replacement.',
        );
      }
      const current = input.contactType === 'phone' ? user.phoneE164 : user.emailNormalized;
      if (current === contact) throw new ApiException(HttpStatus.CONFLICT, 'CONFLICT', 'That is already the contact on this account.');
      await this.assertContactFree(tx, input.contactType, contact, userId);

      const now = new Date();
      await this.approvals.expireStale(tx, { kind: 'ACCOUNT_RECOVERY', targetUserId: userId }, now, requestId);
      return this.approvals.create(tx, {
        kind: 'ACCOUNT_RECOVERY',
        targetUserId: userId,
        payload: {
          recoveryType: 'CONTACT_CHANGE',
          contactType: input.contactType,
          contactHash: this.hasher.hash(contact),
          contactMasked: maskContact(input.contactType, contact),
          evidence: input.evidence,
        },
        reason: input.reason,
        requestedById: actor.userId,
        expiresAt: new Date(now.getTime() + STAFF_APPROVAL_TTL_HOURS * 3_600_000),
        requestId,
      });
    });
    return this.dto(record);
  }

  async createMfaReset(
    actor: AuthenticatedActor,
    userId: string,
    input: CreateMfaResetRequestInput,
    requestId: string,
  ): Promise<StaffApprovalRequestDto> {
    if (userId === actor.userId) {
      throw new ApiException(HttpStatus.FORBIDDEN, 'MAKER_CHECKER_VIOLATION', 'You cannot request an authenticator reset for your own account.');
    }
    const record = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { status: true, emailNormalized: true, platformRoles: { where: { revokedAt: null }, select: { id: true } } },
      });
      if (!user) throw notFound('No user with that id.');
      if (user.status === 'DELETED') {
        throw new ApiException(HttpStatus.CONFLICT, 'INVALID_STATE_TRANSITION', 'A deleted account cannot be recovered.');
      }
      const staffTarget = user.platformRoles.length > 0 || (user.emailNormalized !== null && this.directory.isStaffEmail(user.emailNormalized));
      if (staffTarget && !actor.platformPermissions.includes(PLATFORM_PERMISSIONS.STAFF_MANAGE)) {
        throw new ApiException(HttpStatus.FORBIDDEN, 'PERMISSION_DENIED', 'Only a SUPER_ADMIN can request an authenticator reset for staff.', {
          required: [PLATFORM_PERMISSIONS.STAFF_MANAGE],
        });
      }
      const now = new Date();
      await this.approvals.expireStale(tx, { kind: 'ACCOUNT_RECOVERY', targetUserId: userId }, now, requestId);
      return this.approvals.create(tx, {
        kind: 'ACCOUNT_RECOVERY',
        targetUserId: userId,
        payload: { recoveryType: 'MFA_RESET', evidence: input.evidence },
        reason: input.reason,
        requestedById: actor.userId,
        expiresAt: new Date(now.getTime() + STAFF_APPROVAL_TTL_HOURS * 3_600_000),
        requestId,
      });
    });
    return this.dto(record);
  }

  async list(actor: AuthenticatedActor, query: StaffApprovalListQuery, requestId: string): Promise<{ data: StaffApprovalRequestDto[]; page: PageInfo }> {
    const now = new Date();
    const { records, nextCursor } = await this.approvals.list(
      this.prisma,
      { kind: 'ACCOUNT_RECOVERY', status: query.status, limit: query.limit, cursor: query.cursor },
      now,
    );
    await this.audit.record(this.prisma, {
      actorId: actor.userId,
      actorType: 'STAFF',
      organisationId: null,
      action: ADMIN_AUDIT_ACTIONS.APPROVALS_LISTED,
      resourceType: 'StaffDirectory',
      resourceId: '*',
      requestId,
      metadata: { kind: 'ACCOUNT_RECOVERY', resultCount: records.length },
    });
    const labels = await this.directory.labels(this.prisma, labelIds(records));
    return { data: records.map((record) => toApprovalDto(record, labels, now)), page: { nextCursor, hasMore: nextCursor !== null, limit: query.limit } };
  }

  /** SUPER_ADMIN ≠ requester ≠ target; for a contact change the re-entered contact must match the request. */
  async approve(actor: AuthenticatedActor, approvalId: string, input: ApproveRecoveryRequestInput, requestId: string): Promise<StaffApprovalRequestDto> {
    const decided = await this.prisma.$transaction(
      async (tx) => {
        const record = await this.loadRequest(tx, approvalId);
        const refusal = approvalRefusal({ ...record, status: effectiveStatus(record.status, record.expiresAt, new Date()) }, actor);
        if (refusal) throw refusalException(refusal);
        if (recoveryTypeOf(record) === 'MFA_RESET') return this.applyMfaReset(tx, actor, record, input.reason, requestId);

        const type = record.payload.contactType!;
        if (!input.confirmNewContact) {
          throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, 'SEMANTIC_VALIDATION_ERROR', 'Re-enter the new contact to approve.', {
            field: 'confirmNewContact',
          });
        }
        const contact = normaliseRecoveryContact(type, input.confirmNewContact);
        if (this.hasher.hash(contact) !== record.payload.contactHash) {
          throw new ApiException(
            HttpStatus.UNPROCESSABLE_ENTITY,
            'SEMANTIC_VALIDATION_ERROR',
            'The contact you entered does not match the one in the request. Check the evidence again.',
          );
        }
        await this.assertContactFree(tx, type, contact, record.targetUserId);

        const verifiedAt = new Date();
        try {
          await tx.user.update({
            where: { id: record.targetUserId },
            data: type === 'phone' ? { phoneE164: contact, phoneVerifiedAt: verifiedAt } : { emailNormalized: contact, emailVerifiedAt: verifiedAt },
          });
        } catch (error) {
          if ((error as { code?: string }).code === 'P2002') throw contactLinked();
          throw error;
        }
        const result = await this.approvals.decide(tx, record, { status: 'APPROVED', decidedById: actor.userId, reason: input.reason, requestId });
        await this.audit.record(tx, {
          actorId: actor.userId,
          actorType: 'STAFF',
          organisationId: null,
          action: ADMIN_AUDIT_ACTIONS.USER_RECOVERED,
          resourceType: USER_RESOURCE_TYPE,
          resourceId: record.targetUserId,
          requestId,
          reason: input.reason,
          metadata: { contactType: type, approvalRequestId: record.id, requestedById: record.requestedById },
        });
        await this.outbox.append(tx, {
          eventType: 'user.contact_changed',
          aggregateId: record.targetUserId,
          payload: { userId: record.targetUserId, field: type, verified: true },
        });
        // Supabase Auth last: if it refuses, the whole approval rolls back and can be retried.
        try {
          await this.authAdmin.replaceContact(record.targetUserId, { type, value: contact });
        } catch (error) {
          this.logger.error(`Supabase contact replacement failed for ${record.targetUserId}: ${(error as Error).message}`);
          throw new ApiException(HttpStatus.BAD_GATEWAY, 'UPSTREAM_ERROR', 'Supabase Auth did not accept the change, so nothing was saved. Try again.');
        }
        return result;
      },
      { timeout: 20_000 },
    );
    await this.authAdmin
      .revokeAllSessions(decided.targetUserId)
      .catch((error: Error) => this.logger.error(`Session revocation after recovery failed for ${decided.targetUserId}: ${error.message}`));
    return this.dto(decided);
  }

  async reject(actor: AuthenticatedActor, approvalId: string, input: DecideStaffApprovalInput, requestId: string): Promise<StaffApprovalRequestDto> {
    const decided = await this.prisma.$transaction(async (tx) => {
      const record = await this.loadRequest(tx, approvalId);
      const outcome = rejectionOutcome({ ...record, status: effectiveStatus(record.status, record.expiresAt, new Date()) }, actor);
      if (typeof outcome !== 'string') throw refusalException(outcome);
      return this.approvals.decide(tx, record, { status: outcome, decidedById: actor.userId, reason: input.reason, requestId });
    });
    return this.dto(decided);
  }

  /** Inside the approval transaction; Supabase Auth goes last so a refusal rolls everything back. */
  private async applyMfaReset(tx: PrismaTx, actor: AuthenticatedActor, record: ApprovalRecord, reason: string, requestId: string): Promise<ApprovalRecord> {
    const result = await this.approvals.decide(tx, record, { status: 'APPROVED', decidedById: actor.userId, reason, requestId });
    await this.outbox.append(tx, { eventType: 'user.mfa_removed', aggregateId: record.targetUserId, payload: { userId: record.targetUserId } });
    let factorsRemoved: number;
    try {
      factorsRemoved = await this.authAdmin.deleteMfaFactors(record.targetUserId);
    } catch (error) {
      this.logger.error(`Supabase factor reset failed for ${record.targetUserId}: ${(error as Error).message}`);
      throw new ApiException(HttpStatus.BAD_GATEWAY, 'UPSTREAM_ERROR', 'Supabase Auth did not remove the factors, so nothing was saved. Try again.');
    }
    await this.audit.record(tx, {
      actorId: actor.userId,
      actorType: 'STAFF',
      organisationId: null,
      action: ADMIN_AUDIT_ACTIONS.USER_MFA_RESET,
      resourceType: USER_RESOURCE_TYPE,
      resourceId: record.targetUserId,
      requestId,
      reason,
      metadata: { approvalRequestId: record.id, requestedById: record.requestedById, factorsRemoved },
    });
    return result;
  }

  private async loadRequest(tx: PrismaTx, approvalId: string): Promise<ApprovalRecord> {
    const record = await this.approvals.getForUpdate(tx, approvalId);
    const valid =
      record?.kind === 'ACCOUNT_RECOVERY' &&
      (recoveryTypeOf(record) === 'MFA_RESET' || (record.payload.contactType !== undefined && record.payload.contactHash !== undefined));
    if (!record || !valid) throw notFound('No recovery request with that id.');
    return record;
  }

  private async assertContactFree(db: PrismaTx, type: RecoveryContactType, contact: string, userId: string): Promise<void> {
    const holder = await db.user.findFirst({
      where: { ...(type === 'phone' ? { phoneE164: contact } : { emailNormalized: contact }), id: { not: userId } },
      select: { id: true },
    });
    if (holder) throw contactLinked();
  }

  private async dto(record: ApprovalRecord): Promise<StaffApprovalRequestDto> {
    const labels = await this.directory.labels(this.prisma, labelIds([record]));
    return toApprovalDto(record, labels, new Date());
  }
}

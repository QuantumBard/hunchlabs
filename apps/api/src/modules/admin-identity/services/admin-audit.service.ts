import { Injectable } from '@nestjs/common';
import type { AuthenticatedActor, PlatformPermission } from '@hunchlabs/auth';
import type { AdminAuditEntryDto, AdminAuditLogQuery, AuditTrailQuery, AuditTrailResourceType, PageInfo } from '@hunchlabs/contracts';
import type { Prisma } from '@hunchlabs/database';

import { forbidden } from '../../../common/errors/api.exception';
import { AuditService } from '../../../infrastructure/platform/audit.service';
import { PrismaService, type PrismaTx } from '../../../infrastructure/prisma/prisma.service';
import { ADMIN_AUDIT_ACTIONS } from '../admin-identity.constants';
import { redactAuditMetadata } from '../domain/masking';
import { StaffDirectory } from './staff-directory.service';

/**
 * Who may read the decision trail of a resource (any of the listed permissions). The full audit
 * log stays SUPER_ADMIN-only (`admin.audit:read`, Plan 01 §5.4); decision screens show the trail
 * of the resource being decided to the staff who can decide it.
 */
export const AUDIT_TRAIL_PERMISSIONS: Readonly<Record<AuditTrailResourceType, readonly PlatformPermission[]>> = {
  User: ['admin.user:read'],
  PlatformRoleAssignment: ['admin.staff:manage'],
  StaffApprovalRequest: ['admin.staff:manage', 'admin.user:recover'],
  ModerationCase: ['admin.moderation:decide'],
  Organisation: ['admin.seller:manage', 'admin.moderation:decide'],
  SellerProfile: ['admin.moderation:decide', 'admin.seller:manage'],
  KybDocument: ['admin.moderation:decide'],
  Product: ['admin.moderation:decide', 'admin.catalog:manage'],
  Batch: ['admin.moderation:decide', 'admin.batch:intervene', 'admin.finance:read'],
  BatchTermsVersion: ['admin.moderation:decide'],
  Preorder: ['admin.risk:decide', 'admin.finance:read', 'admin.grievance:manage'],
  RiskSignal: ['admin.risk:decide'],
  Refund: ['admin.finance:read', 'admin.refund:execute'],
  Payout: ['admin.finance:read', 'admin.payout:approve'],
  Grievance: ['admin.grievance:manage'],
  Chargeback: ['admin.finance:read'],
};

export function canReadTrail(permissions: readonly PlatformPermission[], resourceType: AuditTrailResourceType): boolean {
  if (permissions.includes('admin.audit:read')) return true;
  return AUDIT_TRAIL_PERMISSIONS[resourceType].some((permission) => permissions.includes(permission));
}

/** Read-access rows are audited but are not part of a resource's decision trail. */
export const ACCESS_ACTIONS: ReadonlySet<string> = new Set([
  ADMIN_AUDIT_ACTIONS.USERS_SEARCHED,
  ADMIN_AUDIT_ACTIONS.USER_VIEWED,
  ADMIN_AUDIT_ACTIONS.STAFF_LISTED,
  ADMIN_AUDIT_ACTIONS.APPROVALS_LISTED,
  ADMIN_AUDIT_ACTIONS.AUDIT_READ,
  ADMIN_AUDIT_ACTIONS.AUDIT_TRAIL_READ,
]);

type AuditRow = {
  id: string;
  actorId: string | null;
  actorType: string;
  organisationId: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  requestId: string;
  reason: string | null;
  metadata: Prisma.JsonValue;
  createdAt: Date;
};

@Injectable()
export class AdminAuditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly directory: StaffDirectory,
  ) {}

  async toEntries(db: PrismaTx, rows: readonly AuditRow[]): Promise<AdminAuditEntryDto[]> {
    const labels = await this.directory.labels(
      db,
      rows.map((row) => row.actorId),
    );
    return rows.map((row) => ({
      id: row.id,
      actorUserId: row.actorId,
      actorType: row.actorType,
      actorLabel: row.actorId ? (labels.get(row.actorId) ?? 'Unknown') : 'System',
      organisationId: row.organisationId,
      action: row.action,
      subjectType: row.resourceType,
      subjectId: row.resourceId,
      reason: row.reason,
      requestId: row.requestId,
      metadata: redactAuditMetadata(row.metadata),
      createdAt: row.createdAt.toISOString(),
    }));
  }

  /** Newest-first trail of one resource (no access audit; callers audit their own read). */
  async history(db: PrismaTx, resourceType: string, resourceId: string, limit: number): Promise<AdminAuditEntryDto[]> {
    const rows = await db.auditLog.findMany({
      where: { resourceType, resourceId, action: { notIn: [...ACCESS_ACTIONS] } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
    });
    return this.toEntries(db, rows);
  }

  /** `GET /v1/admin/audit-logs` (`admin.audit:read`). */
  async list(actor: AuthenticatedActor, query: AdminAuditLogQuery, requestId: string): Promise<{ data: AdminAuditEntryDto[]; page: PageInfo }> {
    const where: Prisma.AuditLogWhereInput = {
      ...(query.actorUserId ? { actorId: query.actorUserId } : {}),
      ...(query.organisationId ? { organisationId: query.organisationId } : {}),
      ...(query.action ? { action: { startsWith: query.action } } : {}),
      ...(query.resourceType ? { resourceType: query.resourceType } : {}),
      ...(query.resourceId ? { resourceId: query.resourceId } : {}),
      ...(query.from || query.to
        ? { createdAt: { ...(query.from ? { gte: new Date(query.from) } : {}), ...(query.to ? { lte: new Date(query.to) } : {}) } }
        : {}),
    };
    const rows = await this.prisma.auditLog.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > query.limit;
    const pageRows = rows.slice(0, query.limit);
    const data = await this.toEntries(this.prisma, pageRows);
    await this.audit.record(this.prisma, {
      actorId: actor.userId,
      actorType: 'STAFF',
      organisationId: null,
      action: ADMIN_AUDIT_ACTIONS.AUDIT_READ,
      resourceType: 'AuditLog',
      resourceId: '*',
      requestId,
      metadata: { filters: Object.keys(query).filter((key) => key !== 'limit' && key !== 'cursor'), resultCount: data.length },
    });
    return { data, page: { nextCursor: hasMore ? (pageRows[pageRows.length - 1]?.id ?? null) : null, hasMore, limit: query.limit } };
  }

  /** `GET /v1/admin/audit-logs/trail` — permission depends on the resource type. */
  async trail(actor: AuthenticatedActor, query: AuditTrailQuery, requestId: string): Promise<AdminAuditEntryDto[]> {
    if (!canReadTrail(actor.platformPermissions, query.resourceType)) {
      throw forbidden('PERMISSION_DENIED', 'Your staff role does not allow reading this history.', {
        required: AUDIT_TRAIL_PERMISSIONS[query.resourceType],
      });
    }
    const entries = await this.history(this.prisma, query.resourceType, query.resourceId, query.limit);
    await this.audit.record(this.prisma, {
      actorId: actor.userId,
      actorType: 'STAFF',
      organisationId: null,
      action: ADMIN_AUDIT_ACTIONS.AUDIT_TRAIL_READ,
      resourceType: query.resourceType,
      resourceId: query.resourceId,
      requestId,
      metadata: { resultCount: entries.length },
    });
    return entries;
  }
}

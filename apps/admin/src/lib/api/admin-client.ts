import { createApiClient, HttpClient, type Paginated, seg } from '@hunchlabs/api-client';
import {
  type AdminAuditEntryDto,
  adminAuditEntrySchema,
  type AdminAuditLogQuery,
  type AdminPayoutDetailDto,
  type AdminRefundDetailDto,
  type AdminUserDetailDto,
  adminUserDetailSchema,
  type AdminUserSearchQuery,
  type AdminUserSummaryDto,
  adminUserSummarySchema,
  type AdminWaitlistEntryDto,
  type AuditTrailResourceType,
  type ChargebackDto,
  type GrievanceDto,
  type InviteCodeDto,
  type ModerationCaseDetailDto,
  moderationCaseDetailSchema,
  type RiskSignalDto,
  type SignedAssetUrlDto,
  signedAssetUrlSchema,
  type StaffApprovalListQuery,
  type StaffApprovalRequestDto,
  staffApprovalRequestSchema,
  type StaffMemberDto,
  staffMemberSchema,
  type StaffSessionDto,
  staffSessionSchema,
} from '@hunchlabs/contracts';

import { serverEnv } from '../env';

/** Assumed `GET /admin/reconciliation/discrepancies` row (`ReconciliationDiscrepancy`). */
export interface ReconciliationDiscrepancyDto {
  id: string;
  runDate: string;
  kind: string;
  reference: string;
  batchId: string | null;
  paymentId: string | null;
  organisationId: string | null;
  providerMinor: number;
  ledgerMinor: number;
  diffMinor: number;
  status: 'OPEN' | 'RESOLVED' | 'IGNORED';
  resolvedById: string | null;
  resolvedAt: string | null;
  note: string | null;
  createdAt: string;
}

type Query = Record<string, string | number | boolean | null | undefined>;

/**
 * Server-side admin API access with the staff member's token. `api` is the shared
 * `@hunchlabs/api-client` (queues, moderation, interventions, finance). The rest is a thin client
 * for routes the shared client has no area for yet: this console's own staff-identity API, the
 * moderation case detail and file URLs, and detail reads other agents have not shipped
 * (`ASSUMED_READ_ROUTES`).
 */
export function createAdminClient(accessToken: string) {
  const options = {
    baseUrl: serverEnv().apiBaseUrl,
    getAccessToken: () => accessToken,
    fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: 'no-store' }),
  };
  const http = new HttpClient(options);
  const get = <T>(path: string, query?: Query) => http.call<T>({ method: 'GET', path, query });
  const list = <T>(path: string, query?: Query) => http.call<Paginated<T>>({ method: 'GET', path, query, envelope: 'paginated' });

  return {
    api: createApiClient(options),
    identity: {
      session: () => http.call<StaffSessionDto>({ method: 'GET', path: '/admin/session', responseSchema: staffSessionSchema }),
      searchUsers: (query: Partial<AdminUserSearchQuery>) =>
        http.call<Paginated<AdminUserSummaryDto>>({
          method: 'GET',
          path: '/admin/users',
          query: { q: query.q, status: query.status, staffOnly: query.staffOnly === undefined ? undefined : String(query.staffOnly), cursor: query.cursor, limit: query.limit },
          envelope: 'paginated',
          responseSchema: adminUserSummarySchema,
        }),
      user: (userId: string) => http.call<AdminUserDetailDto>({ method: 'GET', path: `/admin/users/${seg(userId)}`, responseSchema: adminUserDetailSchema }),
      staff: () => http.call<StaffMemberDto[]>({ method: 'GET', path: '/admin/staff', responseSchema: staffMemberSchema.array() }),
      grantRequests: (query: Partial<StaffApprovalListQuery> = {}) =>
        http.call<Paginated<StaffApprovalRequestDto>>({
          method: 'GET',
          path: '/admin/staff/grant-requests',
          query: { status: query.status, cursor: query.cursor, limit: query.limit },
          envelope: 'paginated',
          responseSchema: staffApprovalRequestSchema,
        }),
      recoveryRequests: (query: Partial<StaffApprovalListQuery> = {}) =>
        http.call<Paginated<StaffApprovalRequestDto>>({
          method: 'GET',
          path: '/admin/recovery-requests',
          query: { status: query.status, cursor: query.cursor, limit: query.limit },
          envelope: 'paginated',
          responseSchema: staffApprovalRequestSchema,
        }),
      auditLogs: (query: Partial<AdminAuditLogQuery>) =>
        http.call<Paginated<AdminAuditEntryDto>>({
          method: 'GET',
          path: '/admin/audit-logs',
          query: { ...query } as Query,
          envelope: 'paginated',
          responseSchema: adminAuditEntrySchema,
        }),
      auditTrail: (resourceType: AuditTrailResourceType, resourceId: string, limit = 50) =>
        http.call<AdminAuditEntryDto[]>({
          method: 'GET',
          path: '/admin/audit-logs/trail',
          query: { resourceType, resourceId, limit },
          responseSchema: adminAuditEntrySchema.array(),
        }),
    },
    moderation: {
      /** Case plus the reviewer snapshot of its subject (`moderationCaseDetailSchema`, catalog agent). */
      caseDetail: (caseId: string) =>
        http.call<ModerationCaseDetailDto>({ method: 'GET', path: `/admin/moderation/cases/${seg(caseId)}`, responseSchema: moderationCaseDetailSchema }),
      /** ≤ 5-minute signed URL for a private file (KYB documents, evidence). Every mint is audited. */
      assetUrl: (assetId: string) => http.call<SignedAssetUrlDto>({ method: 'GET', path: `/admin/assets/${seg(assetId)}/url`, responseSchema: signedAssetUrlSchema }),
    },
    money: {
      riskSignals: (query: Query = {}) => list<RiskSignalDto>('/admin/risk-signals', query),
      refund: (refundId: string) => get<AdminRefundDetailDto>(`/admin/refunds/${seg(refundId)}`),
      payout: (payoutId: string) => get<AdminPayoutDetailDto>(`/admin/payouts/${seg(payoutId)}`),
      /** Finance-only signed URL for a file attached to this payout (supplier PO, spend proof). */
      payoutFileUrl: (payoutId: string, assetId: string) =>
        http.call<SignedAssetUrlDto>({ method: 'GET', path: `/admin/payouts/${seg(payoutId)}/files/${seg(assetId)}/url`, responseSchema: signedAssetUrlSchema }),
      grievance: (grievanceId: string) => get<GrievanceDto>(`/admin/grievances/${seg(grievanceId)}`),
      discrepancies: (query: Query = {}) => list<ReconciliationDiscrepancyDto>('/admin/reconciliation/discrepancies', query),
      chargeback: (chargebackId: string) => get<ChargebackDto>(`/admin/chargebacks/${seg(chargebackId)}`),
    },
    growth: {
      /** Newest first; `cohort` filters. Codes are shown in full to staff with `admin.seller:manage`. */
      inviteCodes: (query: Query = {}) => get<InviteCodeDto[]>('/admin/invite-codes', query),
      /** Waiting entries by score (masked contacts). */
      waitlist: (query: Query = {}) => get<AdminWaitlistEntryDto[]>('/admin/waitlist', query),
    },
  };
}

export type AdminClient = ReturnType<typeof createAdminClient>;

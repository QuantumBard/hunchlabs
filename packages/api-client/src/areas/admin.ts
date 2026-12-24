import {
  adminBatchInterventionSchema,
  adminQueueItemSchema,
  approvePayoutSchema,
  assignModerationCaseSchema,
  auditLogEntrySchema,
  batchSchema,
  createProhibitedTermSchema,
  dailyReconciliationSchema,
  manualCompleteRefundSchema,
  moderationCaseDetailSchema,
  moderationCaseSchema,
  moderationDecisionSchema,
  organisationSchema,
  payoutSchema,
  prohibitedTermSchema,
  refundSchema,
  reinstateOrganisationSchema,
  resolveRiskSignalSchema,
  retryRefundSchema,
  riskSignalSchema,
  setRiskHoldSchema,
  setSellerTierSchema,
  suspendOrganisationSchema,
  upsertCategorySchema,
  voidPreorderSchema,
  type AdminQueue,
  type AdminQueueItemDto,
  type AuditLogEntryDto,
  type AuditLogQuery,
  type BatchDto,
  type CategoryDto,
  type DailyReconciliationDto,
  type LedgerJournalDto,
  type ModerationCaseDetailDto,
  type ModerationCaseDto,
  type OrganisationDto,
  type PayoutDto,
  type ProhibitedTermDto,
  type RefundDto,
  type RiskSignalDto,
  type SellerProfileDto,
} from '@hunchlabs/contracts';
import { type BodyOf, type HttpClient, type Paginated, type RequestOptions, seg } from '../core/http.js';

export interface AdminQueueListQuery {
  limit?: number | undefined;
  cursor?: string | undefined;
  assignedToMe?: boolean | undefined;
  overdueOnly?: boolean | undefined;
}

/**
 * Platform admin (Plan 02 §11.6) for `apps/admin`. Platform permissions are enforced by the API;
 * ⬆ routes answer 401 `STEP_UP_REQUIRED` until the staff session is aal2-fresh.
 */
export function adminApi(http: HttpClient) {
  return {
    /** `GET /admin/queues/:queue`. */
    queue(queue: AdminQueue, query: AdminQueueListQuery = {}, options?: RequestOptions): Promise<Paginated<AdminQueueItemDto>> {
      return http.call(
        {
          method: 'GET',
          path: `/admin/queues/${seg(queue)}`,
          query: { limit: query.limit, cursor: query.cursor, assignedToMe: query.assignedToMe, overdueOnly: query.overdueOnly },
          envelope: 'paginated',
          responseSchema: adminQueueItemSchema,
        },
        options,
      );
    },
    /** `GET /admin/moderation/cases/:caseId`: the case plus the reviewer snapshot of its subject and earlier cases. */
    moderationCase(caseId: string, options?: RequestOptions): Promise<ModerationCaseDetailDto> {
      return http.call({ method: 'GET', path: `/admin/moderation/cases/${seg(caseId)}`, responseSchema: moderationCaseDetailSchema }, options);
    },
    /** `POST /admin/moderation/cases/:caseId/assign`. */
    assignCase(caseId: string, body: BodyOf<typeof assignModerationCaseSchema>, options?: RequestOptions): Promise<ModerationCaseDto> {
      return http.call(
        {
          method: 'POST',
          path: `/admin/moderation/cases/${seg(caseId)}/assign`,
          body,
          requestSchema: assignModerationCaseSchema,
          responseSchema: moderationCaseSchema,
        },
        options,
      );
    },
    /** `POST /admin/moderation/cases/:caseId/decision` (MFA). */
    decideCase(caseId: string, body: BodyOf<typeof moderationDecisionSchema>, options?: RequestOptions): Promise<ModerationCaseDto> {
      return http.call(
        {
          method: 'POST',
          path: `/admin/moderation/cases/${seg(caseId)}/decision`,
          body,
          requestSchema: moderationDecisionSchema,
          responseSchema: moderationCaseSchema,
        },
        options,
      );
    },
    /** `POST /admin/organisations/:orgId/suspend` ⬆. */
    suspendOrganisation(orgId: string, body: BodyOf<typeof suspendOrganisationSchema>, options?: RequestOptions): Promise<OrganisationDto> {
      return http.call(
        {
          method: 'POST',
          path: `/admin/organisations/${seg(orgId)}/suspend`,
          body,
          requestSchema: suspendOrganisationSchema,
          responseSchema: organisationSchema,
        },
        options,
      );
    },
    /** `POST /admin/organisations/:orgId/reinstate` ⬆. */
    reinstateOrganisation(orgId: string, body: BodyOf<typeof reinstateOrganisationSchema>, options?: RequestOptions): Promise<OrganisationDto> {
      return http.call(
        {
          method: 'POST',
          path: `/admin/organisations/${seg(orgId)}/reinstate`,
          body,
          requestSchema: reinstateOrganisationSchema,
          responseSchema: organisationSchema,
        },
        options,
      );
    },
    /** `POST /admin/organisations/:orgId/tier` ⬆. */
    setSellerTier(orgId: string, body: BodyOf<typeof setSellerTierSchema>, options?: RequestOptions): Promise<SellerProfileDto> {
      return http.call(
        { method: 'POST', path: `/admin/organisations/${seg(orgId)}/tier`, body, requestSchema: setSellerTierSchema },
        options,
      );
    },
    /** `POST /admin/batches/:batchId/force-fail` ⬆🔑. */
    forceFailBatch(batchId: string, body: BodyOf<typeof adminBatchInterventionSchema>, options?: RequestOptions): Promise<BatchDto> {
      return http.call(
        {
          method: 'POST',
          path: `/admin/batches/${seg(batchId)}/force-fail`,
          body,
          idempotent: true,
          requestSchema: adminBatchInterventionSchema,
          responseSchema: batchSchema,
        },
        options,
      );
    },
    /** `POST /admin/batches/:batchId/force-cancel` ⬆🔑. */
    forceCancelBatch(batchId: string, body: BodyOf<typeof adminBatchInterventionSchema>, options?: RequestOptions): Promise<BatchDto> {
      return http.call(
        {
          method: 'POST',
          path: `/admin/batches/${seg(batchId)}/force-cancel`,
          body,
          idempotent: true,
          requestSchema: adminBatchInterventionSchema,
          responseSchema: batchSchema,
        },
        options,
      );
    },
    /** `POST /admin/batches/:batchId/risk-hold` ⬆🔑. */
    setRiskHold(batchId: string, body: BodyOf<typeof setRiskHoldSchema>, options?: RequestOptions): Promise<BatchDto> {
      return http.call(
        {
          method: 'POST',
          path: `/admin/batches/${seg(batchId)}/risk-hold`,
          body,
          idempotent: true,
          requestSchema: setRiskHoldSchema,
          responseSchema: batchSchema,
        },
        options,
      );
    },
    /** `POST /admin/preorders/:id/void` 🔑. */
    voidPreorder(preorderId: string, body: BodyOf<typeof voidPreorderSchema>, options?: RequestOptions): Promise<unknown> {
      return http.call(
        { method: 'POST', path: `/admin/preorders/${seg(preorderId)}/void`, body, idempotent: true, requestSchema: voidPreorderSchema },
        options,
      );
    },
    /** Resolve a risk signal (assumed: `POST /admin/risk-signals/:id/resolve`). */
    resolveRiskSignal(signalId: string, body: BodyOf<typeof resolveRiskSignalSchema>, options?: RequestOptions): Promise<RiskSignalDto> {
      return http.call(
        {
          method: 'POST',
          path: `/admin/risk-signals/${seg(signalId)}/resolve`,
          body,
          requestSchema: resolveRiskSignalSchema,
          responseSchema: riskSignalSchema,
        },
        options,
      );
    },
    /** `POST /admin/refunds/:id/retry` ⬆🔑 (FINANCE). */
    retryRefund(refundId: string, body: BodyOf<typeof retryRefundSchema>, options?: RequestOptions): Promise<RefundDto> {
      return http.call(
        {
          method: 'POST',
          path: `/admin/refunds/${seg(refundId)}/retry`,
          body,
          idempotent: true,
          requestSchema: retryRefundSchema,
          responseSchema: refundSchema,
        },
        options,
      );
    },
    /** `POST /admin/refunds/:id/manual-complete` ⬆🔑 (FINANCE). */
    manualCompleteRefund(refundId: string, body: BodyOf<typeof manualCompleteRefundSchema>, options?: RequestOptions): Promise<RefundDto> {
      return http.call(
        {
          method: 'POST',
          path: `/admin/refunds/${seg(refundId)}/manual-complete`,
          body,
          idempotent: true,
          requestSchema: manualCompleteRefundSchema,
          responseSchema: refundSchema,
        },
        options,
      );
    },
    /** `POST /admin/payouts/:id/approve` ⬆🔑 (FINANCE; approver ≠ requester). */
    approvePayout(payoutId: string, body: BodyOf<typeof approvePayoutSchema>, options?: RequestOptions): Promise<PayoutDto> {
      return http.call(
        {
          method: 'POST',
          path: `/admin/payouts/${seg(payoutId)}/approve`,
          body,
          idempotent: true,
          requestSchema: approvePayoutSchema,
          responseSchema: payoutSchema,
        },
        options,
      );
    },
    /** `GET /admin/reconciliation/daily?date=YYYY-MM-DD`. */
    dailyReconciliation(date: string, options?: RequestOptions): Promise<DailyReconciliationDto> {
      return http.call(
        { method: 'GET', path: '/admin/reconciliation/daily', query: { date }, responseSchema: dailyReconciliationSchema },
        options,
      );
    },
    /** `GET /admin/ledger/batches/:id`. */
    batchLedger(batchId: string, options?: RequestOptions): Promise<LedgerJournalDto[]> {
      return http.call({ method: 'GET', path: `/admin/ledger/batches/${seg(batchId)}` }, options);
    },
    /** `GET /admin/categories`. Deferred: the API does not serve this yet (expect 404/501). */
    categories(options?: RequestOptions): Promise<CategoryDto[]> {
      return http.call({ method: 'GET', path: '/admin/categories' }, options);
    },
    /** `POST /admin/categories`. Deferred: the API does not serve this yet (expect 404/501). */
    upsertCategory(body: BodyOf<typeof upsertCategorySchema>, options?: RequestOptions): Promise<CategoryDto> {
      return http.call({ method: 'POST', path: '/admin/categories', body, requestSchema: upsertCategorySchema }, options);
    },
    /** `GET /admin/prohibited-terms`. Deferred: the API does not serve this yet (expect 404/501). */
    prohibitedTerms(options?: RequestOptions): Promise<ProhibitedTermDto[]> {
      return http.call({ method: 'GET', path: '/admin/prohibited-terms' }, options);
    },
    /** `POST /admin/prohibited-terms`. Deferred: the API does not serve this yet (expect 404/501). */
    createProhibitedTerm(body: BodyOf<typeof createProhibitedTermSchema>, options?: RequestOptions): Promise<ProhibitedTermDto> {
      return http.call(
        {
          method: 'POST',
          path: '/admin/prohibited-terms',
          body,
          requestSchema: createProhibitedTermSchema,
          responseSchema: prohibitedTermSchema,
        },
        options,
      );
    },
    /** `GET /admin/audit-logs`. */
    auditLogs(query: Partial<AuditLogQuery> = {}, options?: RequestOptions): Promise<Paginated<AuditLogEntryDto>> {
      return http.call(
        {
          method: 'GET',
          path: '/admin/audit-logs',
          query: {
            limit: query.limit,
            cursor: query.cursor,
            actorUserId: query.actorUserId,
            organisationId: query.organisationId,
            action: query.action,
            from: query.from,
            to: query.to,
          },
          envelope: 'paginated',
          responseSchema: auditLogEntrySchema,
        },
        options,
      );
    },
  };
}

export type AdminApi = ReturnType<typeof adminApi>;

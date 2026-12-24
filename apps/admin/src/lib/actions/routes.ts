import {
  acceptChargebackSchema,
  acknowledgeGrievanceSchema,
  adminBatchInterventionSchema,
  adminCreateInviteCodesSchema,
  adminInviteWaitlistCohortSchema,
  approvePayoutSchema,
  approveRecoveryRequestSchema,
  assignModerationCaseSchema,
  chargebackEvidenceSchema,
  createMfaResetRequestSchema,
  createRecoveryRequestSchema,
  decideStaffApprovalSchema,
  grantPlatformRoleSchema,
  manualApproveRefundSchema,
  manualCompleteRefundSchema,
  moderationDecisionSchema,
  reactivateUserSchema,
  reinstateOrganisationSchema,
  rejectPayoutSchema,
  resolveGrievanceSchema,
  resolveReconciliationDiscrepancySchema,
  resolveRiskSignalSchema,
  retryRefundSchema,
  revealUserPiiSchema,
  revokePlatformRoleSchema,
  setRiskHoldSchema,
  suspendOrganisationSchema,
  suspendUserSchema,
  verifyPayoutPoSchema,
  voidPreorderSchema,
} from '@hunchlabs/contracts';
import type { SchemaLike } from '@hunchlabs/api-client';

/**
 * Every POST the console may send, by name. The server action only calls routes listed here,
 * with path params limited to ids and role names, and validates bodies against the contract
 * schema when one exists (the API validates again). `assumed` routes are not in Plan 02 §11.6
 * yet: the console renders them and reports "endpoint not available" until they ship.
 */
export interface ActionRouteSpec {
  path: string;
  schema?: SchemaLike;
  /** 🔑 money/irreversible command: send an Idempotency-Key, reused on step-up retries. */
  idempotent?: boolean;
  assumed?: boolean;
}

export const ADMIN_ACTION_ROUTES = {
  // Moderation and seller/batch interventions (catalog agent; Plan 02 §11.6)
  'moderation.decide': { path: '/admin/moderation/cases/:caseId/decision', schema: moderationDecisionSchema },
  'moderation.assign': { path: '/admin/moderation/cases/:caseId/assign', schema: assignModerationCaseSchema },
  'organisation.suspend': { path: '/admin/organisations/:orgId/suspend', schema: suspendOrganisationSchema },
  'organisation.reinstate': { path: '/admin/organisations/:orgId/reinstate', schema: reinstateOrganisationSchema },
  'batch.riskHold': { path: '/admin/batches/:batchId/risk-hold', schema: setRiskHoldSchema, idempotent: true },
  'batch.forceFail': { path: '/admin/batches/:batchId/force-fail', schema: adminBatchInterventionSchema, idempotent: true },
  'batch.forceCancel': { path: '/admin/batches/:batchId/force-cancel', schema: adminBatchInterventionSchema, idempotent: true },
  'preorder.void': { path: '/admin/preorders/:preorderId/void', schema: voidPreorderSchema, idempotent: true },
  'riskSignal.resolve': { path: '/admin/risk-signals/:signalId/resolve', schema: resolveRiskSignalSchema },
  // Money (money agent)
  'refund.retry': { path: '/admin/refunds/:refundId/retry', schema: retryRefundSchema, idempotent: true },
  'refund.manualComplete': { path: '/admin/refunds/:refundId/manual-complete', schema: manualCompleteRefundSchema, idempotent: true },
  // Checker step for a recorded manual refund (a different Finance member from the recorder).
  'refund.manualApprove': { path: '/admin/refunds/:refundId/manual-approve', schema: manualApproveRefundSchema, idempotent: true },
  // Tranche A: the supplier PO is verified before approval (requester ≠ verifier ≠ approver).
  'payout.verifyPo': { path: '/admin/payouts/:payoutId/verify-po', schema: verifyPayoutPoSchema, idempotent: true },
  'payout.approve': { path: '/admin/payouts/:payoutId/approve', schema: approvePayoutSchema, idempotent: true },
  'payout.reject': { path: '/admin/payouts/:payoutId/reject', schema: rejectPayoutSchema },
  'grievance.acknowledge': { path: '/admin/grievances/:grievanceId/acknowledge', schema: acknowledgeGrievanceSchema },
  'grievance.resolve': { path: '/admin/grievances/:grievanceId/resolve', schema: resolveGrievanceSchema },
  'discrepancy.resolve': { path: '/admin/reconciliation/discrepancies/:discrepancyId/resolve', schema: resolveReconciliationDiscrepancySchema },
  'chargeback.accept': { path: '/admin/chargebacks/:chargebackId/accept', schema: acceptChargebackSchema, idempotent: true },
  'chargeback.submitEvidence': { path: '/admin/chargebacks/:chargebackId/evidence', schema: chargebackEvidenceSchema, idempotent: true },
  // Staff identity (admin-identity, this console's own API)
  'user.revealPii': { path: '/admin/users/:userId/pii-reveal', schema: revealUserPiiSchema },
  'user.suspend': { path: '/admin/users/:userId/suspend', schema: suspendUserSchema },
  'user.reactivate': { path: '/admin/users/:userId/reactivate', schema: reactivateUserSchema },
  'user.recoveryRequest': { path: '/admin/users/:userId/recovery-requests', schema: createRecoveryRequestSchema },
  'user.mfaResetRequest': { path: '/admin/users/:userId/mfa-reset-requests', schema: createMfaResetRequestSchema },
  'recovery.approve': { path: '/admin/recovery-requests/:approvalId/approve', schema: approveRecoveryRequestSchema },
  'recovery.reject': { path: '/admin/recovery-requests/:approvalId/reject', schema: decideStaffApprovalSchema },
  'staff.grant': { path: '/admin/staff/grants', schema: grantPlatformRoleSchema },
  // Pilot gating (growth): invite codes and waitlist cohorts (`admin.seller:manage`).
  'inviteCode.create': { path: '/admin/invite-codes', schema: adminCreateInviteCodesSchema },
  'inviteCode.disable': { path: '/admin/invite-codes/:inviteCodeId/disable' },
  'waitlist.inviteCohort': { path: '/admin/waitlist/invitations', schema: adminInviteWaitlistCohortSchema },
  'staff.approveGrant': { path: '/admin/staff/grant-requests/:approvalId/approve', schema: decideStaffApprovalSchema },
  'staff.rejectGrant': { path: '/admin/staff/grant-requests/:approvalId/reject', schema: decideStaffApprovalSchema },
  'staff.revoke': { path: '/admin/staff/:userId/roles/:role/revoke', schema: revokePlatformRoleSchema },
} as const satisfies Record<string, ActionRouteSpec>;

export type AdminActionRoute = keyof typeof ADMIN_ACTION_ROUTES;

const PARAM_VALUE = /^[A-Za-z0-9_-]{1,64}$/;

export function isAdminActionRoute(value: unknown): value is AdminActionRoute {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(ADMIN_ACTION_ROUTES, value);
}

export function routeSpec(route: AdminActionRoute): ActionRouteSpec {
  return ADMIN_ACTION_ROUTES[route];
}

/** Fills `:params`; null when a param is missing, unexpected or not an id-like token. */
export function buildActionPath(route: unknown, params: Readonly<Record<string, string>>): string | null {
  if (!isAdminActionRoute(route)) return null;
  const template = ADMIN_ACTION_ROUTES[route].path;
  const names = [...template.matchAll(/:([A-Za-z]+)/g)].map((match) => match[1] as string);
  if (Object.keys(params).some((key) => !names.includes(key))) return null;
  let path: string = template;
  for (const name of names) {
    const value = params[name];
    if (typeof value !== 'string' || !PARAM_VALUE.test(value)) return null;
    path = path.replace(`:${name}`, encodeURIComponent(value));
  }
  return path;
}

/** `GET` routes the console reads that Plan 02 §11.6 does not list yet (reported to `main`). */
// The money reads (risk signals, refunds, payouts, grievances, discrepancies, chargebacks) all ship
// now; list a read here again only while its API route does not exist.
export const ASSUMED_READ_ROUTES: readonly string[] = [];

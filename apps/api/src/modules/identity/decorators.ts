import { applyDecorators, createParamDecorator, type ExecutionContext, SetMetadata, UseGuards } from '@nestjs/common';
import type { AuthenticatedActor, Permission, PlatformPermission, StepUpAction, TenantContext } from '@hunchlabs/auth';

import type { ApiRequest } from '../../common/request';
import { MfaEnrolledGuard } from './guards/mfa-enrolled.guard';
import { MfaGuard } from './guards/mfa.guard';
import { PermissionGuard } from './guards/permission.guard';
import { RecentAuthGuard } from './guards/recent-auth.guard';
import { StaffGuard } from './guards/staff.guard';
import { StepUpGuard } from './guards/step-up.guard';
import { TenantContextGuard } from './guards/tenant-context.guard';
import { VerifiedGuard } from './guards/verified.guard';

import {
  ALLOW_WITHOUT_CONSENT_KEY,
  IS_PUBLIC_KEY,
  RECENT_AUTH_KEY,
  REQUIRED_PERMISSIONS_KEY,
  REQUIRED_PLATFORM_PERMISSIONS_KEY,
  REQUIRED_VERIFIED_KEY,
  type RecentAuthMetadata,
  STEP_UP_KEY,
  type StepUpMetadata,
  type VerifiedContact,
} from './metadata';

export type { RecentAuthMetadata, StepUpMetadata, VerifiedContact } from './metadata';

/** Opt a route out of the global AuthGuard (health, public storefront, webhooks). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Identity endpoints a signed-in user must reach before consenting (`/v1/me`, bootstrap, consents). */
export const AllowWithoutConsent = () => SetMetadata(ALLOW_WITHOUT_CONSENT_KEY, true);

/**
 * Org routes: resolves the tenant from `:organisationId` or `X-Organisation-Id` (non-members
 * get 404) and requires every listed permission (403 PERMISSION_DENIED).
 */
export const RequirePermissions = (...permissions: Permission[]) =>
  applyDecorators(SetMetadata(REQUIRED_PERMISSIONS_KEY, permissions), UseGuards(TenantContextGuard, PermissionGuard));

/** Plan 02's spelling of `RequirePermissions` for a single permission. */
export const RequirePermission = (permission: Permission) => RequirePermissions(permission);

/** Org route that needs membership but no specific permission. */
export const RequireTenant = () => UseGuards(TenantContextGuard);

/** Staff routes: platform role + aal2 on every request + the listed platform permissions. */
export const RequirePlatformPermissions = (...permissions: PlatformPermission[]) =>
  applyDecorators(SetMetadata(REQUIRED_PLATFORM_PERMISSIONS_KEY, permissions), UseGuards(StaffGuard));

/** Requires `aal2` (401 MFA_REQUIRED). */
export const RequireMfa = () => UseGuards(MfaGuard);

/**
 * ⬆ actions (Plan 01 §7.2): aal2 with a TOTP verification no older than `maxAgeSec`
 * (default STEP_UP_MAX_AGE_SEC = 300), else 401 STEP_UP_REQUIRED `{ requiredAal, maxAgeSec }`.
 * Name the action from `STEP_UP_ACTIONS`, e.g. `@RequireStepUp('CHANGE_PAYOUT_ACCOUNT')`.
 */
export const RequireStepUp = (action: StepUpAction | null = null, options: { maxAgeSec?: number } = {}) =>
  applyDecorators(SetMetadata(STEP_UP_KEY, { action, ...options } satisfies StepUpMetadata), UseGuards(StepUpGuard));

/** Buyer-sensitive actions: any primary auth within `maxAgeSec` (default 600), else 401 REAUTH_REQUIRED. */
export const RequireRecentAuth = (options: RecentAuthMetadata = {}) =>
  applyDecorators(SetMetadata(RECENT_AUTH_KEY, options), UseGuards(RecentAuthGuard));

/** Checkout, org creation: 403 PHONE_VERIFICATION_REQUIRED / EMAIL_VERIFICATION_REQUIRED. */
export const RequireVerified = (...contacts: VerifiedContact[]) =>
  applyDecorators(SetMetadata(REQUIRED_VERIFIED_KEY, contacts), UseGuards(VerifiedGuard));

/** OWNER payout/publish: a verified TOTP factor must exist (403 MFA_ENROLMENT_REQUIRED). */
export const RequireMfaEnrolled = () => UseGuards(MfaEnrolledGuard);

export const CurrentActor = createParamDecorator((_data: unknown, context: ExecutionContext): AuthenticatedActor => {
  const request = context.switchToHttp().getRequest<ApiRequest>();
  if (!request.actor) throw new Error('CurrentActor used on a route without the AuthGuard');
  return request.actor;
});

export const CurrentTenant = createParamDecorator((_data: unknown, context: ExecutionContext): TenantContext => {
  const request = context.switchToHttp().getRequest<ApiRequest>();
  if (!request.tenant) throw new Error('CurrentTenant used on a route without TenantContextGuard');
  return request.tenant;
});

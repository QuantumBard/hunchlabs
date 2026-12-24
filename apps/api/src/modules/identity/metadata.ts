import type { StepUpAction } from '@hunchlabs/auth';

export const IS_PUBLIC_KEY = 'hl:isPublic';
export const ALLOW_WITHOUT_CONSENT_KEY = 'hl:allowWithoutConsent';
export const REQUIRED_PERMISSIONS_KEY = 'hl:requiredPermissions';
export const REQUIRED_PLATFORM_PERMISSIONS_KEY = 'hl:requiredPlatformPermissions';
export const STEP_UP_KEY = 'hl:stepUp';
export const RECENT_AUTH_KEY = 'hl:recentAuth';
export const REQUIRED_VERIFIED_KEY = 'hl:requiredVerified';

export interface StepUpMetadata {
  /** Named action from `STEP_UP_ACTIONS` (recorded for audits and error details). */
  action: StepUpAction | null;
  /** Defaults to STEP_UP_MAX_AGE_SEC (300). */
  maxAgeSec?: number;
}

export interface RecentAuthMetadata {
  /** Defaults to RECENT_AUTH_MAX_AGE_SEC (600). */
  maxAgeSec?: number;
}

export type VerifiedContact = 'phone' | 'email';

/**
 * Client-safe session API for UI code (`@/lib/session`). Server components import
 * `@/lib/session/server` instead.
 *
 * - `useSession()` → `{ status, configured, session, user, accessToken }`
 * - `useMe()` → `{ me, status, error, refresh }` (shared `/v1/me` cache)
 * - `apiRequest<T>(path, { method, body, accessToken, organisationId })`, `ApiError`
 * - `getAccessToken()`, `signOut(scope)`
 */
export {
  ApiError,
  apiRequest,
  hasApiErrorCode,
  isApiError,
  toApiError,
  type ApiFieldError,
  type ApiMethod,
  type ApiRequestOptions,
} from './api';
export {
  describeAuthError,
  passwordProblem,
  PASSWORD_HINT,
  PASSWORD_MIN_LENGTH,
  sanitiseErrorCode,
  type AuthErrorAction,
  type FriendlyAuthError,
} from './auth-errors';
export {
  bootstrapAccount,
  buildBootstrapInput,
  needsBootstrap,
  type ConsentChoice,
  type MarketingChoice,
} from './bootstrap';
export { apiBaseUrl, isSupabaseConfigured, publicApiBaseUrl, turnstileSiteKey } from './config';
export {
  bootstrapAttribution,
  browserCookies,
  clearInviteCookie,
  getOrCreateDeviceId,
  readInviteToken,
  readLastOrgSlug,
  rememberLastOrganisation,
  setInviteCookie,
  type CookieReader,
} from './cookies';
export {
  continueHref,
  parseIntent,
  resolvePostAuthRoute,
  safeRedirectPath,
  signInHref,
  withQuery,
  workspaceHref,
  type PostAuthDecision,
  type PostAuthInput,
} from './post-auth-router';
export { loadMe, primeMe, refreshMe, useMe, type MeState, type MeStatus, type UseMeResult } from './use-me';
export {
  getAccessToken,
  refreshAccessToken,
  requireSupabase,
  signOut,
  useSession,
  type SessionState,
  type SessionStatus,
  type SignOutScope,
} from './use-session';

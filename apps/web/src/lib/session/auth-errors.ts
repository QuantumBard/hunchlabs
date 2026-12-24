/**
 * Maps Supabase Auth errors, Send-SMS-hook messages and HunchLabs API error codes to short,
 * friendly copy (Plan 01 §15.1). Pure: no React, no Supabase client.
 *
 * Copy never confirms whether an account exists for a contact (K-2: no account enumeration),
 * except where the user is already signed in and is linking a contact to *their* account.
 */

/** What the UI should offer next to the message. */
export type AuthErrorAction =
  | 'retry'
  | 'resend'
  | 'signin'
  | 'reauth'
  | 'step_up'
  | 'enrol_mfa'
  | 'consent'
  | 'use_email'
  | 'none';

export interface FriendlyAuthError {
  /** Supabase `error.code`, API `error.code`, or a local code (`unknown`, `network`). */
  code: string;
  message: string;
  action: AuthErrorAction;
}

export interface DescribeAuthErrorContext {
  /** Which contact a conflict or change refers to. */
  field?: 'email' | 'phone';
}

const NETWORK_MESSAGE = 'We could not reach HunchLabs. Check your connection and try again.';
const GENERIC_MESSAGE = 'Something went wrong. Please try again.';
const SESSION_ENDED = 'Your session has ended. Sign in again to continue.';
const REAUTH_MESSAGE = 'For your security, confirm it’s you with a new one-time code, then try again.';
const STEP_UP_MESSAGE = 'Confirm with your authenticator app to continue.';
const PHONE_CONFLICT = 'This number is already linked to another HunchLabs account. Sign in with it instead.';
const EMAIL_CONFLICT = 'This email is already linked to another HunchLabs account. Sign in with it instead.';
const PASSWORD_RULES = 'Use at least 10 characters, with both letters and numbers.';

const SUPABASE_MESSAGES: Record<string, { message: string; action: AuthErrorAction }> = {
  otp_expired: { message: 'That code is incorrect or has expired. Check it, or request a new code.', action: 'resend' },
  otp_disabled: { message: 'One-time codes are not available for this sign-in method.', action: 'none' },
  over_sms_send_rate_limit: {
    message: 'Too many codes were sent to this number. Wait a few minutes, or continue with email instead.',
    action: 'use_email',
  },
  over_email_send_rate_limit: {
    message: 'Too many emails were sent to this address. Wait a few minutes before asking for another code.',
    action: 'retry',
  },
  over_request_rate_limit: { message: 'Too many attempts. Wait a minute and try again.', action: 'retry' },
  sms_send_failed: {
    message: 'We could not send the SMS. Try again, or continue with email instead.',
    action: 'use_email',
  },
  captcha_failed: { message: 'The security check failed. Refresh the page and try again.', action: 'retry' },
  phone_exists: { message: PHONE_CONFLICT, action: 'signin' },
  email_exists: { message: EMAIL_CONFLICT, action: 'signin' },
  user_already_exists: { message: EMAIL_CONFLICT, action: 'signin' },
  identity_already_exists: {
    message: 'That Google account is already linked to another HunchLabs account.',
    action: 'none',
  },
  single_identity_not_deletable: {
    message: 'You can’t remove your only sign-in method. Add another one first.',
    action: 'none',
  },
  email_conflict_identity_not_deletable: {
    message: 'This sign-in method can’t be removed because it shares an email with your account. Change your email first.',
    action: 'none',
  },
  manual_linking_disabled: { message: 'Linking another sign-in method is not available yet.', action: 'none' },
  identity_not_found: { message: 'That sign-in method is no longer linked to your account.', action: 'none' },
  weak_password: { message: `That password is too weak. ${PASSWORD_RULES}`, action: 'none' },
  same_password: { message: 'Your new password must be different from your current one.', action: 'none' },
  invalid_credentials: {
    message: 'That email and password don’t match. Try again, or sign in with a one-time code instead.',
    action: 'none',
  },
  email_not_confirmed: { message: 'Verify your email first: sign in with a one-time code instead.', action: 'none' },
  phone_not_confirmed: { message: 'Verify your mobile number first: sign in with a one-time code instead.', action: 'none' },
  reauthentication_needed: { message: REAUTH_MESSAGE, action: 'reauth' },
  reauthentication_not_valid: { message: 'That confirmation code is incorrect or has expired.', action: 'reauth' },
  reauth_nonce_missing: { message: REAUTH_MESSAGE, action: 'reauth' },
  insufficient_aal: { message: STEP_UP_MESSAGE, action: 'step_up' },
  mfa_verification_failed: {
    message: 'That code is incorrect. Check your authenticator app and try again.',
    action: 'retry',
  },
  mfa_verification_rejected: { message: 'That code was rejected. Try again in a moment.', action: 'retry' },
  mfa_challenge_expired: { message: 'The verification timed out. Enter a new code.', action: 'retry' },
  mfa_factor_not_found: { message: 'That authenticator app is no longer set up. Refresh and try again.', action: 'retry' },
  mfa_factor_name_conflict: { message: 'An authenticator with that name already exists.', action: 'retry' },
  too_many_enrolled_mfa_factors: {
    message: 'You already have the maximum number of authenticator apps. Remove one first.',
    action: 'none',
  },
  mfa_totp_enroll_not_enabled: { message: 'Authenticator apps are not available yet.', action: 'none' },
  mfa_totp_verify_not_enabled: { message: 'Authenticator apps are not available yet.', action: 'none' },
  signup_disabled: { message: 'New sign-ups are paused right now. Please try again later.', action: 'none' },
  user_banned: { message: 'This account is suspended. Contact HunchLabs support for help.', action: 'none' },
  phone_provider_disabled: {
    message: 'Sign-in by SMS is not available right now. Continue with email instead.',
    action: 'use_email',
  },
  email_provider_disabled: { message: 'Sign-in by email is not available right now.', action: 'none' },
  provider_disabled: { message: 'That sign-in method is not available right now.', action: 'none' },
  oauth_provider_not_supported: { message: 'Google sign-in is not available right now.', action: 'none' },
  email_address_invalid: { message: 'That email address can’t receive codes. Use a different one.', action: 'none' },
  email_address_not_authorized: {
    message: 'We can’t send email to that address yet. Use a different one.',
    action: 'none',
  },
  validation_failed: { message: 'Check the mobile number or email and try again.', action: 'none' },
  session_not_found: { message: SESSION_ENDED, action: 'signin' },
  session_expired: { message: SESSION_ENDED, action: 'signin' },
  refresh_token_not_found: { message: SESSION_ENDED, action: 'signin' },
  refresh_token_already_used: { message: SESSION_ENDED, action: 'signin' },
  bad_jwt: { message: SESSION_ENDED, action: 'signin' },
  user_not_found: { message: SESSION_ENDED, action: 'signin' },
  flow_state_not_found: {
    message: 'That sign-in link has expired or was opened in a different browser. Please start again.',
    action: 'signin',
  },
  flow_state_expired: {
    message: 'That sign-in link has expired or was opened in a different browser. Please start again.',
    action: 'signin',
  },
  bad_code_verifier: {
    message: 'That sign-in link has expired or was opened in a different browser. Please start again.',
    action: 'signin',
  },
  bad_oauth_state: { message: 'Google sign-in could not be completed. Please try again.', action: 'signin' },
  bad_oauth_callback: { message: 'Google sign-in could not be completed. Please try again.', action: 'signin' },
  hook_timeout: {
    message: 'We could not send your code right now. Try again in a moment, or continue with email instead.',
    action: 'use_email',
  },
  hook_timeout_after_retry: {
    message: 'We could not send your code right now. Try again in a moment, or continue with email instead.',
    action: 'use_email',
  },
  hook_payload_over_size_limit: { message: GENERIC_MESSAGE, action: 'retry' },
  hook_payload_invalid_content_type: { message: GENERIC_MESSAGE, action: 'retry' },
  request_timeout: { message: 'The request timed out. Please try again.', action: 'retry' },
  conflict: { message: 'Something changed in another tab. Refresh the page and try again.', action: 'retry' },
};

/** Local codes passed in redirects (`/auth/signin?error=…`). */
const LOCAL_MESSAGES: Record<string, { message: string; action: AuthErrorAction }> = {
  oauth: { message: 'Google sign-in could not be completed. Please try again.', action: 'retry' },
  link_failed: { message: 'We couldn’t link that account. Please try again.', action: 'retry' },
  auth_unavailable: {
    message: 'Sign-in is not available in this environment right now. Please try again later.',
    action: 'none',
  },
  session_rejected: { message: SESSION_ENDED, action: 'signin' },
  auth_not_configured: {
    message: 'Sign-in is not configured in this environment (Supabase Auth keys are missing).',
    action: 'none',
  },
};

/**
 * Messages our Send-SMS hook returns (apps/api `sms-hook.service.ts`). Supabase passes the hook's
 * message through, so these are shown verbatim.
 */
export const SMS_HOOK_MESSAGES: readonly string[] = [
  'SMS sign-in is not configured. Please continue with email.',
  'Only Indian mobile numbers (+91) can receive sign-in codes.',
  'A code is already being sent.',
  'Too many codes were sent to this number. Wait a while, or continue with email instead.',
  'Too many codes were sent to this number today. Try again tomorrow, or continue with email instead.',
  'We cannot send SMS codes to new numbers right now. Please continue with email instead.',
  'SMS delivery is temporarily unavailable.',
  'We could not send the SMS. Try again, or continue with email instead.',
];

function matchHookMessage(message: string): string | null {
  const trimmed = message.trim();
  for (const known of SMS_HOOK_MESSAGES) {
    if (trimmed === known || trimmed.endsWith(known)) return known;
  }
  return /continue with email( instead)?\.?$/i.test(trimmed) && trimmed.length <= 200 ? trimmed : null;
}

interface ErrorLike {
  name?: unknown;
  code?: unknown;
  status?: unknown;
  message?: unknown;
  details?: unknown;
}

function asErrorLike(error: unknown): ErrorLike | null {
  if (typeof error === 'object' && error !== null) return error as ErrorLike;
  return null;
}

function inviteExpiredMessage(details: unknown): string {
  const reason =
    typeof details === 'object' && details !== null && 'reason' in details
      ? (details as { reason?: unknown }).reason
      : undefined;
  if (reason === 'revoked') return 'This invitation was withdrawn. Ask the team to send a new one.';
  if (reason === 'accepted') return 'This invitation has already been used.';
  return 'This invitation has expired. Ask the team to send a new one.';
}

function describeApiCode(
  code: string,
  status: number | undefined,
  message: string | undefined,
  details: unknown,
  context: DescribeAuthErrorContext,
): FriendlyAuthError | null {
  const conflict = context.field === 'email' ? EMAIL_CONFLICT : PHONE_CONFLICT;
  switch (code) {
    case 'NETWORK_ERROR':
      return { code, message: NETWORK_MESSAGE, action: 'retry' };
    case 'AUTH_UNAVAILABLE':
      return { code, message: LOCAL_MESSAGES.auth_not_configured!.message, action: 'none' };
    case 'REAUTH_REQUIRED':
      return { code, message: REAUTH_MESSAGE, action: 'reauth' };
    case 'STEP_UP_REQUIRED':
    case 'MFA_REQUIRED':
      return { code, message: STEP_UP_MESSAGE, action: 'step_up' };
    case 'MFA_ENROLMENT_REQUIRED':
      return { code, message: 'Set up an authenticator app first, then try again.', action: 'enrol_mfa' };
    case 'AUTH_REQUIRED':
    case 'UNAUTHORIZED':
    case 'SESSION_REVOKED':
      return { code, message: SESSION_ENDED, action: 'signin' };
    case 'ACCOUNT_SUSPENDED':
      return { code, message: 'This account is suspended. Contact HunchLabs support for help.', action: 'none' };
    case 'ACCOUNT_NOT_PROVISIONED':
    case 'CONSENT_REQUIRED':
    case 'CONSENT_VERSION_MISMATCH':
      return {
        code,
        message: 'Please review and accept the Terms and Privacy Notice to continue.',
        action: 'consent',
      };
    case 'CAPTCHA_FAILED':
      return { code, message: SUPABASE_MESSAGES.captcha_failed!.message, action: 'retry' };
    case 'PERMISSION_DENIED':
    case 'FORBIDDEN':
    case 'STAFF_ONLY':
      return { code, message: 'You don’t have permission to do that.', action: 'none' };
    case 'EMAIL_VERIFICATION_REQUIRED':
      return { code, message: 'Verify your email address first, then try again.', action: 'none' };
    case 'PHONE_VERIFICATION_REQUIRED':
      return { code, message: 'Verify your mobile number first, then try again.', action: 'none' };
    case 'INVITE_EMAIL_MISMATCH':
      return {
        code,
        message: 'This invitation was sent to a different email address. Switch to that account to accept it.',
        action: 'signin',
      };
    case 'INVITE_EXPIRED':
      return { code, message: inviteExpiredMessage(details), action: 'none' };
    case 'CONTACT_ALREADY_LINKED':
      return { code, message: conflict, action: 'signin' };
    case 'RATE_LIMITED':
      return { code, message: 'Too many attempts. Wait a minute and try again.', action: 'retry' };
    case 'NOT_FOUND':
      return { code, message: 'We couldn’t find that. It may have been removed.', action: 'none' };
    case 'CONFLICT':
    case 'VALIDATION_ERROR':
    case 'SEMANTIC_VALIDATION_ERROR':
    case 'INVALID_STATE_TRANSITION':
      return {
        code,
        message: message && message.length <= 240 ? message : 'Some details need attention. Check them and try again.',
        action: 'none',
      };
    case 'SERVICE_UNAVAILABLE':
    case 'UPSTREAM_ERROR':
    case 'INTERNAL_ERROR':
    case 'INVALID_RESPONSE':
      return {
        code,
        message: 'Something went wrong on our side. Please try again in a moment.',
        action: 'retry',
      };
    default:
      if (status !== undefined && status >= 500) {
        return { code, message: 'Something went wrong on our side. Please try again in a moment.', action: 'retry' };
      }
      return null;
  }
}

/** Friendly copy for anything an auth flow can throw (or for a `?error=` code from a redirect). */
export function describeAuthError(error: unknown, context: DescribeAuthErrorContext = {}): FriendlyAuthError {
  if (typeof error === 'string') {
    const local = LOCAL_MESSAGES[error] ?? SUPABASE_MESSAGES[error];
    if (local) return { code: error, ...local };
    const fromApi = describeApiCode(error, undefined, undefined, undefined, context);
    return fromApi ?? { code: 'unknown', message: GENERIC_MESSAGE, action: 'retry' };
  }

  const like = asErrorLike(error);
  if (!like) return { code: 'unknown', message: GENERIC_MESSAGE, action: 'retry' };

  const code = typeof like.code === 'string' ? like.code : undefined;
  const status = typeof like.status === 'number' ? like.status : undefined;
  const message = typeof like.message === 'string' ? like.message : undefined;
  const name = typeof like.name === 'string' ? like.name : undefined;

  if (name === 'ApiError' && code) {
    const fromApi = describeApiCode(code, status, message, like.details, context);
    if (fromApi) return fromApi;
  }

  if (code === 'phone_exists' || code === 'email_exists' || code === 'user_already_exists') {
    const field = context.field ?? (code === 'phone_exists' ? 'phone' : 'email');
    return { code, message: field === 'phone' ? PHONE_CONFLICT : EMAIL_CONFLICT, action: 'signin' };
  }

  if (message) {
    const hook = matchHookMessage(message);
    if (hook) return { code: code ?? 'sms_hook', message: hook, action: 'use_email' };
  }

  if (code && SUPABASE_MESSAGES[code]) return { code, ...SUPABASE_MESSAGES[code]! };
  if (code) {
    const fromApi = describeApiCode(code, status, message, like.details, context);
    if (fromApi) return fromApi;
  }

  // Real fetch failures only: a TypeError from a bug, or a retryable 500, is not "network".
  const fetchFailed = name === 'TypeError' && /fetch|network|load failed/i.test(message ?? '');
  const retryable = name === 'AuthRetryableFetchError' && (status === undefined || status === 0 || status >= 502);
  if (status === 0 || fetchFailed || retryable) {
    return { code: 'network', message: NETWORK_MESSAGE, action: 'retry' };
  }
  if (name === 'AuthWeakPasswordError') {
    return { code: 'weak_password', message: SUPABASE_MESSAGES.weak_password!.message, action: 'none' };
  }
  if (name === 'AuthSessionMissingError') {
    return { code: 'session_not_found', message: SESSION_ENDED, action: 'signin' };
  }
  if (status === 429) return { code: code ?? 'rate_limited', message: 'Too many attempts. Wait a minute and try again.', action: 'retry' };
  if (status !== undefined && status >= 500) {
    return { code: code ?? 'server_error', message: 'Something went wrong on our side. Please try again in a moment.', action: 'retry' };
  }
  return { code: code ?? 'unknown', message: GENERIC_MESSAGE, action: 'retry' };
}

/** `?error=` values are sanitised to this shape before they are put in a URL. */
export function sanitiseErrorCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const value = raw.trim().toLowerCase();
  return /^[a-z0-9_]{1,64}$/.test(value) ? value : null;
}

export const PASSWORD_MIN_LENGTH = 10;

/** Client-side mirror of the Supabase password policy (min 10, letters and digits). */
export function passwordProblem(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'Use both letters and numbers.';
  if (password.length > 72) return 'Use at most 72 characters.';
  return null;
}

export const PASSWORD_HINT = PASSWORD_RULES;

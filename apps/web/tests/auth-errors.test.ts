import { describe, expect, it } from 'vitest';
import { ApiError, hasApiErrorCode, isApiError } from '@/lib/session/api';
import {
  describeAuthError,
  PASSWORD_HINT,
  PASSWORD_MIN_LENGTH,
  passwordProblem,
  sanitiseErrorCode,
  SMS_HOOK_MESSAGES,
} from '@/lib/session/auth-errors';

/** Shape of `@supabase/auth-js` errors (`AuthApiError` etc.). */
function authError(code: string | undefined, message = 'raw provider message', status = 400, name = 'AuthApiError') {
  return Object.assign(new Error(message), { name, code, status });
}

function apiError(code: string, status: number, details: Record<string, unknown> | null = null, message = 'server said no') {
  return new ApiError({ status, code, message, details });
}

describe('describeAuthError: Supabase Auth', () => {
  it('maps wrong or expired codes to a resend hint', () => {
    expect(describeAuthError(authError('otp_expired'))).toMatchObject({ code: 'otp_expired', action: 'resend' });
  });

  it('never leaks the raw provider message for known codes', () => {
    for (const code of ['otp_expired', 'over_sms_send_rate_limit', 'over_email_send_rate_limit', 'invalid_credentials', 'captcha_failed']) {
      const friendly = describeAuthError(authError(code, 'Internal: token mismatch at row 42'));
      expect(friendly.message, code).not.toContain('row 42');
      expect(friendly.message.length, code).toBeGreaterThan(10);
    }
  });

  it('uses the exact conflict copy for an already linked number or email', () => {
    expect(describeAuthError(authError('phone_exists')).message).toBe(
      'This number is already linked to another HunchLabs account. Sign in with it instead.',
    );
    expect(describeAuthError(authError('email_exists')).message).toBe(
      'This email is already linked to another HunchLabs account. Sign in with it instead.',
    );
    expect(describeAuthError(authError('user_already_exists'), { field: 'phone' })).toMatchObject({
      message: 'This number is already linked to another HunchLabs account. Sign in with it instead.',
      action: 'signin',
    });
  });

  it('passes the SMS hook messages through, so buyers can switch to email', () => {
    for (const message of SMS_HOOK_MESSAGES) {
      expect(describeAuthError(authError('hook_error', message, 422)).message).toBe(message);
    }
    expect(describeAuthError(authError(undefined, 'Error sending SMS: We could not send the SMS. Try again, or continue with email instead.', 500))).toMatchObject({
      message: 'We could not send the SMS. Try again, or continue with email instead.',
      action: 'use_email',
    });
  });

  it('asks for re-authentication when Supabase needs a nonce', () => {
    expect(describeAuthError(authError('reauthentication_needed'))).toMatchObject({ action: 'reauth' });
  });

  it('treats fetch failures as network errors', () => {
    expect(describeAuthError(authError(undefined, 'Failed to fetch', 0, 'AuthRetryableFetchError'))).toMatchObject({
      code: 'network',
      action: 'retry',
    });
    expect(describeAuthError(new TypeError('Failed to fetch'))).toMatchObject({ code: 'network' });
  });

  it('does not call bugs or server errors "network" problems', () => {
    expect(describeAuthError(new TypeError("Cannot read properties of undefined (reading 'qr_code')")).code).not.toBe('network');
    expect(describeAuthError(authError(undefined, 'Error generating QR Code', 500, 'AuthRetryableFetchError')).message).toContain('on our side');
    expect(describeAuthError(authError('unexpected_failure', 'Error generating QR Code', 500)).message).not.toContain('QR');
    expect(describeAuthError(authError(undefined, 'Bad gateway', 502, 'AuthRetryableFetchError')).code).toBe('network');
  });

  it('falls back to a generic message for unknown errors', () => {
    const friendly = describeAuthError(authError('something_new', 'SQL error: relation "x" does not exist', 400));
    expect(friendly.message).not.toContain('SQL');
    expect(describeAuthError(null).code).toBe('unknown');
    expect(describeAuthError(42).code).toBe('unknown');
  });
});

describe('describeAuthError: HunchLabs API', () => {
  it.each([
    ['REAUTH_REQUIRED', 401, 'reauth'],
    ['STEP_UP_REQUIRED', 401, 'step_up'],
    ['MFA_REQUIRED', 403, 'step_up'],
    ['MFA_ENROLMENT_REQUIRED', 403, 'enrol_mfa'],
    ['CONSENT_REQUIRED', 403, 'consent'],
    ['ACCOUNT_NOT_PROVISIONED', 403, 'consent'],
    ['UNAUTHORIZED', 401, 'signin'],
    ['INVITE_EMAIL_MISMATCH', 403, 'signin'],
    ['RATE_LIMITED', 429, 'retry'],
    ['NETWORK_ERROR', 0, 'retry'],
    ['INTERNAL_ERROR', 500, 'retry'],
  ])('%s → %s', (code, status, action) => {
    expect(describeAuthError(apiError(code, status)).action).toBe(action);
  });

  it('explains why an invitation cannot be used', () => {
    expect(describeAuthError(apiError('INVITE_EXPIRED', 410, { reason: 'revoked' })).message).toContain('withdrawn');
    expect(describeAuthError(apiError('INVITE_EXPIRED', 410, { reason: 'accepted' })).message).toContain('already been used');
    expect(describeAuthError(apiError('INVITE_EXPIRED', 410, { reason: 'expired' })).message).toContain('expired');
    expect(describeAuthError(apiError('INVITE_EXPIRED', 410)).message).toContain('expired');
  });

  it('picks the conflict copy by field', () => {
    expect(describeAuthError(apiError('CONTACT_ALREADY_LINKED', 409), { field: 'email' }).message).toContain('This email');
    expect(describeAuthError(apiError('CONTACT_ALREADY_LINKED', 409), { field: 'phone' }).message).toContain('This number');
  });

  it('shows short validation messages from the API, but not long ones', () => {
    expect(describeAuthError(apiError('VALIDATION_ERROR', 400, null, 'Enter a valid email.')).message).toBe('Enter a valid email.');
    expect(describeAuthError(apiError('VALIDATION_ERROR', 400, null, 'x'.repeat(300))).message).not.toContain('xxxx');
  });

  it('hides server error text', () => {
    expect(describeAuthError(apiError('SOMETHING_ODD', 503, null, 'pg: connection refused')).message).not.toContain('pg:');
  });

  it('accepts ?error= codes from redirects', () => {
    expect(describeAuthError('oauth').message).toContain('Google');
    expect(describeAuthError('auth_unavailable').action).toBeDefined();
    expect(describeAuthError('session_rejected').action).toBe('signin');
    expect(describeAuthError('not-a-known-code').code).toBe('unknown');
  });

  it('type guards', () => {
    const error = apiError('INVITE_EXPIRED', 410);
    expect(isApiError(error)).toBe(true);
    expect(isApiError(new Error('x'))).toBe(false);
    expect(hasApiErrorCode(error, 'NOT_FOUND', 'INVITE_EXPIRED')).toBe(true);
    expect(hasApiErrorCode(error, 'NOT_FOUND')).toBe(false);
  });
});

describe('sanitiseErrorCode', () => {
  it('keeps simple codes and drops anything else', () => {
    expect(sanitiseErrorCode('OAuth')).toBe('oauth');
    expect(sanitiseErrorCode('link_failed')).toBe('link_failed');
    expect(sanitiseErrorCode('<script>')).toBeNull();
    expect(sanitiseErrorCode('a b')).toBeNull();
    expect(sanitiseErrorCode('x'.repeat(65))).toBeNull();
    expect(sanitiseErrorCode(null)).toBeNull();
  });
});

describe('passwordProblem', () => {
  it('mirrors the Supabase policy: at least 10 characters with letters and digits', () => {
    expect(PASSWORD_MIN_LENGTH).toBe(10);
    expect(PASSWORD_HINT).toContain('10');
    expect(passwordProblem('short1')).not.toBeNull();
    expect(passwordProblem('onlyletters')).not.toBeNull();
    expect(passwordProblem('1234567890')).not.toBeNull();
    expect(passwordProblem(`a1${'x'.repeat(71)}`)).not.toBeNull();
    expect(passwordProblem('batchgoal2026')).toBeNull();
  });
});

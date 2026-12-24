import type { SmsSenderPort } from '@hunchlabs/application';

/** DI token for the OTP SMS provider selected by `SMS_PROVIDER` (Plan 01 K-3). */
export const SMS_PROVIDER = Symbol('SMS_PROVIDER');

export type SmsProviderName = 'mock' | 'msg91';

/**
 * Sends a one-time code to an Indian mobile number. `idempotencyKey` is the hook's `webhook-id`,
 * so a provider that supports it can drop duplicates on its side too.
 */
export interface SmsProviderPort extends SmsSenderPort {
  readonly name: SmsProviderName;
}

/**
 * Provider failure. `retryable` (timeouts, 5xx, network) makes the hook answer 503 + `retry-after`
 * so Supabase retries; anything else is reported to the user as a send failure.
 */
export class SmsProviderError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly providerStatus: number | null = null,
  ) {
    super(message);
    this.name = 'SmsProviderError';
  }
}

/** `+91 98•••••10`: safe for logs and UI. */
export function maskPhone(phoneE164: string): string {
  const digits = phoneE164.replace(/\D/g, '');
  if (digits.length < 6) return '•••';
  const national = digits.startsWith('91') && digits.length === 12 ? digits.slice(2) : digits;
  return `+91 ${national.slice(0, 2)}${'•'.repeat(Math.max(0, national.length - 4))}${national.slice(-2)}`;
}

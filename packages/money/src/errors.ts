import type { ApiErrorCode } from '@hunchlabs/contracts';

/**
 * Error raised by the money engine. Carries the stable API error code and HTTP status so the
 * API maps it 1:1 onto the error envelope; the worker treats `retryable` errors as transient.
 */
export class MoneyError extends Error {
  constructor(
    public readonly code: ApiErrorCode,
    public readonly status: number,
    message: string,
    public readonly details: Record<string, unknown> | null = null,
    public readonly retryable = false,
  ) {
    super(message);
    this.name = 'MoneyError';
  }
}

export const notFound = (what: string) => new MoneyError('NOT_FOUND', 404, `${what} was not found.`);
export const conflict = (message: string, details?: Record<string, unknown>, code: ApiErrorCode = 'CONFLICT') =>
  new MoneyError(code, 409, message, details ?? null);
export const invalidState = (message: string, details?: Record<string, unknown>) =>
  new MoneyError('INVALID_STATE_TRANSITION', 409, message, details ?? null);
export const semantic = (message: string, details?: Record<string, unknown>, code: ApiErrorCode = 'SEMANTIC_VALIDATION_ERROR') =>
  new MoneyError(code, 422, message, details ?? null);
export const forbiddenMoney = (code: ApiErrorCode, message: string, details?: Record<string, unknown>) =>
  new MoneyError(code, 403, message, details ?? null);
export const upstream = (message: string, details?: Record<string, unknown>) =>
  new MoneyError('UPSTREAM_ERROR', 502, message, details ?? null, true);

export function isMoneyError(error: unknown): error is MoneyError {
  return error instanceof MoneyError;
}

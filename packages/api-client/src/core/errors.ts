import {
  API_ERROR_CODES,
  type ApiErrorCode,
  type ErrorEnvelope,
  type StepUpRequiredDetails,
} from '@hunchlabs/contracts';

export interface ApiFieldError {
  path: string;
  code: string;
  message: string;
}

/**
 * Every failure from the API client is an `ApiClientError`: HTTP errors parsed from the standard
 * envelope `{ error: { code, message, fieldErrors?, details? }, requestId }`, client-side request
 * validation failures (`VALIDATION_ERROR`, status 0) and network failures (`SERVICE_UNAVAILABLE`,
 * status 0). UIs switch on `code`, never on `message`.
 */
export class ApiClientError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly fieldErrors: readonly ApiFieldError[];
  readonly details: Record<string, unknown> | null;
  readonly requestId: string | null;
  /** True when the request never reached the API (offline, DNS, CORS) or was aborted. */
  readonly network: boolean;

  constructor(input: {
    status: number;
    code: ApiErrorCode;
    message: string;
    fieldErrors?: readonly ApiFieldError[] | undefined;
    details?: Record<string, unknown> | null | undefined;
    requestId?: string | null | undefined;
    network?: boolean | undefined;
    cause?: unknown;
  }) {
    super(input.message, input.cause === undefined ? undefined : { cause: input.cause });
    this.name = 'ApiClientError';
    this.status = input.status;
    this.code = input.code;
    this.fieldErrors = input.fieldErrors ?? [];
    this.details = input.details ?? null;
    this.requestId = input.requestId ?? null;
    this.network = input.network ?? false;
  }

  /** The original envelope shape (for logging or re-throwing across a boundary). */
  toEnvelope(): ErrorEnvelope {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.fieldErrors.length > 0 ? { fieldErrors: [...this.fieldErrors] } : {}),
        details: this.details,
      },
      requestId: this.requestId ?? 'req_client',
    };
  }

  /** Field errors keyed by dotted path (`tiers.0.priceMinor`), first message wins. */
  fieldErrorMap(): Record<string, string> {
    const map: Record<string, string> = {};
    for (const fieldError of this.fieldErrors) {
      if (!(fieldError.path in map)) map[fieldError.path] = fieldError.message;
    }
    return map;
  }
}

export function isApiClientError(error: unknown): error is ApiClientError {
  return error instanceof ApiClientError;
}

export function hasErrorCode(error: unknown, ...codes: ApiErrorCode[]): error is ApiClientError {
  return isApiClientError(error) && codes.includes(error.code);
}

/** 401 `STEP_UP_REQUIRED` (Plan 01 §7.2): the caller must re-verify with an aal2 factor and retry. */
export function isStepUpRequired(error: unknown): error is ApiClientError {
  return hasErrorCode(error, 'STEP_UP_REQUIRED', 'REAUTH_REQUIRED', 'MFA_REQUIRED');
}

export function stepUpDetails(error: ApiClientError): StepUpRequiredDetails | null {
  const details = error.details;
  if (!details) return null;
  const requiredAal = details['requiredAal'];
  const maxAgeSec = details['maxAgeSec'];
  if (requiredAal === 'aal2' && typeof maxAgeSec === 'number' && maxAgeSec > 0) {
    return { requiredAal, maxAgeSec };
  }
  return null;
}

const KNOWN_CODES = new Set<string>(API_ERROR_CODES);

function isApiErrorCode(value: unknown): value is ApiErrorCode {
  return typeof value === 'string' && KNOWN_CODES.has(value);
}

/** Fallback code when the body is not a valid envelope (proxies, HTML error pages, crashes). */
export function codeForStatus(status: number): ApiErrorCode {
  if (status === 400 || status === 422) return 'VALIDATION_ERROR';
  if (status === 401) return 'UNAUTHORIZED';
  if (status === 403) return 'FORBIDDEN';
  if (status === 404) return 'NOT_FOUND';
  if (status === 409) return 'CONFLICT';
  if (status === 429) return 'RATE_LIMITED';
  if (status === 502 || status === 504) return 'UPSTREAM_ERROR';
  if (status === 503) return 'SERVICE_UNAVAILABLE';
  return 'INTERNAL_ERROR';
}

function asFieldErrors(value: unknown): ApiFieldError[] {
  if (!Array.isArray(value)) return [];
  const result: ApiFieldError[] = [];
  for (const item of value) {
    if (item && typeof item === 'object') {
      const record = item as Record<string, unknown>;
      const path = record['path'];
      const message = record['message'];
      if (typeof message === 'string') {
        result.push({
          path: Array.isArray(path) ? path.join('.') : typeof path === 'string' ? path : '',
          code: typeof record['code'] === 'string' ? (record['code'] as string) : 'invalid',
          message,
        });
      }
    }
  }
  return result;
}

/**
 * Builds an `ApiClientError` from an HTTP error response body. Tolerates non-envelope bodies:
 * unknown codes fall back to the status mapping and the request id falls back to the
 * `x-request-id` response header.
 */
export function parseErrorBody(status: number, body: unknown, headerRequestId: string | null): ApiClientError {
  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
  const errorPart =
    record && record['error'] && typeof record['error'] === 'object'
      ? (record['error'] as Record<string, unknown>)
      : null;
  const requestId =
    (record && typeof record['requestId'] === 'string' ? (record['requestId'] as string) : null) ?? headerRequestId;
  if (!errorPart) {
    return new ApiClientError({
      status,
      code: codeForStatus(status),
      message: status >= 500 ? 'The service is temporarily unavailable.' : `Request failed (${status}).`,
      requestId,
    });
  }
  const rawCode = errorPart['code'];
  const details = errorPart['details'];
  return new ApiClientError({
    status,
    code: isApiErrorCode(rawCode) ? rawCode : codeForStatus(status),
    message: typeof errorPart['message'] === 'string' ? (errorPart['message'] as string) : `Request failed (${status}).`,
    fieldErrors: asFieldErrors(errorPart['fieldErrors']),
    details: details && typeof details === 'object' && !Array.isArray(details) ? (details as Record<string, unknown>) : null,
    requestId,
  });
}

/** Minimal structural view of a zod issue, so this package does not import zod itself. */
interface IssueLike {
  path: ReadonlyArray<string | number>;
  code: string;
  message: string;
}

export function validationErrorFromIssues(issues: readonly IssueLike[], message = 'Some fields need attention.'): ApiClientError {
  return new ApiClientError({
    status: 0,
    code: 'VALIDATION_ERROR',
    message,
    fieldErrors: issues.map((issue) => ({ path: issue.path.join('.'), code: issue.code, message: issue.message })),
  });
}

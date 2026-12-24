import { isApiClientError } from '@hunchlabs/api-client';

/**
 * What a failed admin API call means for a screen. "Endpoint not available" is a 404 whose body
 * is Nest's unknown-route message (`Cannot GET /v1/...`), as opposed to a missing resource.
 */
export type LoadErrorKind = 'missing-endpoint' | 'not-found' | 'forbidden' | 'step-up' | 'session' | 'unavailable' | 'error';

export interface LoadError {
  kind: LoadErrorKind;
  status: number;
  code: string;
  message: string;
  requestId: string | null;
  /** The route the screen called (shown in the "endpoint not available" state). */
  route: string;
  details: Record<string, unknown> | null;
  fieldErrors: ReadonlyArray<{ path: string; message: string }>;
}

const UNKNOWN_ROUTE = /^Cannot (GET|POST|PUT|PATCH|DELETE) \//;

export function isMissingEndpoint(status: number, code: string, message: string): boolean {
  return status === 404 && code === 'NOT_FOUND' && UNKNOWN_ROUTE.test(message);
}

export function classifyStatus(status: number, code: string, message: string, network = false): LoadErrorKind {
  if (network || status === 0) return 'unavailable';
  if (isMissingEndpoint(status, code, message)) return 'missing-endpoint';
  if (status === 404) return 'not-found';
  if (status === 401 && (code === 'STEP_UP_REQUIRED' || code === 'MFA_REQUIRED')) return 'step-up';
  if (status === 401) return 'session';
  if (status === 403) return 'forbidden';
  if (status === 502 || status === 503 || status === 504) return 'unavailable';
  return 'error';
}

export function classifyApiError(error: unknown, route: string): LoadError {
  if (isApiClientError(error)) {
    return {
      kind: classifyStatus(error.status, error.code, error.message, error.network),
      status: error.status,
      code: error.code,
      message: error.message,
      requestId: error.requestId,
      route,
      details: error.details,
      fieldErrors: error.fieldErrors.map((fieldError) => ({ path: fieldError.path, message: fieldError.message })),
    };
  }
  return {
    kind: 'error',
    status: 0,
    code: 'INTERNAL_ERROR',
    message: error instanceof Error ? error.message : 'Unexpected error',
    requestId: null,
    route,
    details: null,
    fieldErrors: [],
  };
}

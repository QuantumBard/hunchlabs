/**
 * Minimal `/v1` API caller for the auth surfaces (Plan 01 §15). Universal: works in the browser
 * (bearer token from the Supabase session, `X-Device-Id` from `hl_did`) and on the server (pass
 * `deviceId` and `baseUrl` explicitly).
 *
 * Success bodies are `{ data, requestId }` and resolve to `data`; error bodies are
 * `{ error: { code, message, details, fieldErrors }, requestId }` and reject with {@link ApiError}.
 */
import { apiBaseUrl } from './config';
import { getOrCreateDeviceId } from './cookies';

export type ApiMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface ApiFieldError {
  path: string;
  code: string;
  message: string;
}

/** Client-side codes for failures that never reached the API. */
export type ClientErrorCode = 'NETWORK_ERROR' | 'INVALID_RESPONSE' | 'AUTH_UNAVAILABLE';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown> | null;
  readonly fieldErrors: ApiFieldError[];
  readonly requestId: string | null;

  constructor(init: {
    status: number;
    code: string;
    message: string;
    details?: Record<string, unknown> | null;
    fieldErrors?: ApiFieldError[];
    requestId?: string | null;
  }) {
    super(init.message);
    this.name = 'ApiError';
    this.status = init.status;
    this.code = init.code;
    this.details = init.details ?? null;
    this.fieldErrors = init.fieldErrors ?? [];
    this.requestId = init.requestId ?? null;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/** True for an {@link ApiError} with one of the given codes. */
export function hasApiErrorCode(error: unknown, ...codes: string[]): error is ApiError {
  return isApiError(error) && codes.includes(error.code);
}

export interface ApiRequestOptions {
  method?: ApiMethod;
  body?: unknown;
  accessToken?: string | null;
  /** Sent as `X-Organisation-Id` (seller routes). */
  organisationId?: string | null;
  query?: Record<string, string | number | boolean | null | undefined>;
  signal?: AbortSignal;
  /** Overrides the runtime default (`apiBaseUrl()`). */
  baseUrl?: string;
  /** Server-side callers pass the request's `hl_did`; browsers read or create it. */
  deviceId?: string | null;
  /** Test seam. */
  fetchImpl?: typeof fetch;
}

function buildUrl(baseUrl: string, path: string, query: ApiRequestOptions['query']): string {
  const normalisedPath = path.startsWith('/') ? path : `/${path}`;
  const versioned = normalisedPath.startsWith('/v1/') ? normalisedPath : `/v1${normalisedPath}`;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null) continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return `${baseUrl}${versioned}${qs ? `?${qs}` : ''}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readFieldErrors(value: unknown): ApiFieldError[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is ApiFieldError =>
      isRecord(item) && typeof item.path === 'string' && typeof item.message === 'string',
  ).map((item) => ({ path: item.path, code: typeof item.code === 'string' ? item.code : 'invalid', message: item.message }));
}

function errorFromBody(status: number, body: unknown, headerRequestId: string | null): ApiError {
  const envelope = isRecord(body) && isRecord(body.error) ? body.error : null;
  const requestId =
    (isRecord(body) && typeof body.requestId === 'string' ? body.requestId : null) ?? headerRequestId;
  if (!envelope) {
    return new ApiError({
      status,
      code: status >= 500 ? 'UPSTREAM_ERROR' : 'INVALID_RESPONSE',
      message: `Unexpected response from the API (HTTP ${status}).`,
      requestId,
    });
  }
  return new ApiError({
    status,
    code: typeof envelope.code === 'string' ? envelope.code : 'INTERNAL_ERROR',
    message: typeof envelope.message === 'string' ? envelope.message : 'Request failed.',
    details: isRecord(envelope.details) ? envelope.details : null,
    fieldErrors: readFieldErrors(envelope.fieldErrors),
    requestId,
  });
}

/**
 * Calls `/v1{path}` and resolves to the response's `data` (or `undefined` for 204).
 * Rejects with {@link ApiError}; network failures use status 0 and code `NETWORK_ERROR`.
 */
export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const method = options.method ?? (options.body === undefined ? 'GET' : 'POST');
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.accessToken) headers.Authorization = `Bearer ${options.accessToken}`;
  if (options.organisationId) headers['X-Organisation-Id'] = options.organisationId;
  const deviceId = options.deviceId === undefined ? getOrCreateDeviceId() : options.deviceId;
  if (deviceId) headers['X-Device-Id'] = deviceId;

  const fetchImpl = options.fetchImpl ?? fetch;
  const url = buildUrl(options.baseUrl ?? apiBaseUrl(), path, options.query);

  let response: Response;
  try {
    response = await fetchImpl(url, {
      method,
      headers,
      cache: 'no-store',
      credentials: 'omit',
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'We could not reach HunchLabs. Check your connection and try again.',
    });
  }

  const headerRequestId = response.headers.get('x-request-id');
  if (response.status === 204) return undefined as T;

  const text = await response.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      throw new ApiError({
        status: response.status,
        code: response.ok ? 'INVALID_RESPONSE' : 'UPSTREAM_ERROR',
        message: `Unexpected response from the API (HTTP ${response.status}).`,
        requestId: headerRequestId,
      });
    }
  }

  if (!response.ok) throw errorFromBody(response.status, body, headerRequestId);
  if (isRecord(body) && 'data' in body) return body.data as T;
  return body as T;
}

/** Normalises anything thrown into an {@link ApiError} (unknown errors become `INTERNAL_ERROR`). */
export function toApiError(error: unknown): ApiError {
  if (isApiError(error)) return error;
  return new ApiError({
    status: 0,
    code: 'INTERNAL_ERROR',
    message: error instanceof Error ? error.message : 'Something went wrong.',
  });
}

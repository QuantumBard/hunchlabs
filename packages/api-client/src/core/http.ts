import type { PageInfo } from '@hunchlabs/contracts';
import { ApiClientError, parseErrorBody, validationErrorFromIssues } from './errors.js';

/**
 * Structural view of a zod schema (`safeParse`, `_input`, `_output`), so the client can validate
 * against `@hunchlabs/contracts` schemas without depending on zod directly.
 */
export interface SchemaLike {
  readonly _input: unknown;
  readonly _output: unknown;
  safeParse(
    data: unknown,
  ):
    | { success: true; data: unknown }
    | { success: false; error: { issues: ReadonlyArray<{ path: ReadonlyArray<string | number>; code: string; message: string }> } };
}

type SchemaIssue = { path: ReadonlyArray<string | number>; code: string; message: string };

/**
 * Array view of an item schema for list responses (`GET` endpoints returning `T[]` inside the
 * single envelope). Structural, so the client still needs no direct zod dependency.
 */
export function listOf<S extends SchemaLike>(item: S): SchemaLike & { readonly _input: Array<S['_input']>; readonly _output: Array<S['_output']> } {
  return {
    _input: [] as Array<S['_input']>,
    _output: [] as Array<S['_output']>,
    safeParse(data: unknown) {
      if (!Array.isArray(data)) {
        return { success: false as const, error: { issues: [{ path: [], code: 'invalid_type', message: 'Expected an array' }] } };
      }
      const issues: SchemaIssue[] = [];
      const parsedItems: unknown[] = [];
      data.forEach((value, index) => {
        const result = item.safeParse(value);
        if (result.success) parsedItems.push(result.data);
        else issues.push(...result.error.issues.map((issue) => ({ ...issue, path: [index, ...issue.path] })));
      });
      return issues.length ? { success: false as const, error: { issues } } : { success: true as const, data: parsedItems };
    },
  };
}

/** What a caller may send for a schema (defaults optional). */
export type BodyOf<S extends SchemaLike> = S['_input'];
/** What the API returns for a schema. */
export type DataOf<S extends SchemaLike> = S['_output'];

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type QueryValue = string | number | boolean | null | undefined;
export type QueryParams = Record<string, QueryValue>;

/** Next.js extends `RequestInit` with `next: { revalidate, tags }`; typed loosely so this package stays framework-free. */
export type FetchInitExtras = Omit<RequestInit, 'method' | 'body' | 'headers' | 'signal'> & {
  next?: { revalidate?: number | false; tags?: string[] };
};

export interface RequestOptions {
  signal?: AbortSignal | undefined;
  /**
   * Idempotency key for money/irreversible commands (🔑 in Plan 02 §11). Reuse the same key when
   * retrying the same user intent; a fresh one is generated when omitted.
   */
  idempotencyKey?: string | undefined;
  headers?: Record<string, string> | undefined;
  fetchInit?: FetchInitExtras | undefined;
  /** Never send the access token (public, cacheable reads). */
  anonymous?: boolean | undefined;
}

export type ResponseValidationMode = 'off' | 'warn' | 'strict';

export interface ResponseValidationIssue {
  method: HttpMethod;
  path: string;
  issues: ReadonlyArray<{ path: ReadonlyArray<string | number>; message: string }>;
}

export interface ApiClientOptions {
  /** API origin without `/v1`, e.g. `http://localhost:4000` or `https://api.hunchlabs.in`. */
  baseUrl: string;
  /** Bearer token source (Supabase session). Return null when signed out. */
  getAccessToken?: (() => Promise<string | null | undefined> | string | null | undefined) | undefined;
  /** Seller context for `/v1` seller routes (`X-Organisation-Id`). */
  organisationId?: string | null | undefined;
  /** `hl_did` device id sent as `X-Device-Id` (Plan 01 §15.2). */
  getDeviceId?: (() => string | null | undefined) | undefined;
  fetch?: typeof fetch | undefined;
  /** Validate request bodies with the contract schema before sending (default true). */
  validateRequests?: boolean | undefined;
  /** Validate responses against the contract schema (default `off`). */
  validateResponses?: ResponseValidationMode | undefined;
  onResponseValidationIssue?: ((issue: ResponseValidationIssue) => void) | undefined;
  defaultHeaders?: Record<string, string> | undefined;
  generateIdempotencyKey?: (() => string) | undefined;
}

export interface Paginated<T> {
  items: T[];
  page: PageInfo;
}

export interface CallSpec {
  method: HttpMethod;
  path: string;
  query?: QueryParams | undefined;
  body?: unknown;
  /** Contract schema for the body; when set (and validation is on) the parsed output is sent. */
  requestSchema?: SchemaLike | undefined;
  /** Contract schema for `data` (single) or each item (paginated). */
  responseSchema?: SchemaLike | undefined;
  /** 🔑 command: sends `Idempotency-Key`. */
  idempotent?: boolean | undefined;
  /**
   * Seller route: `true` sends `X-Organisation-Id` and fails fast without one; `'optional'` sends it
   * only when the client has a seller context (uploads are used by buyers and sellers).
   */
  tenant?: boolean | 'optional' | undefined;
  /** `single` = `{data}`, `paginated` = `{data[], page}`, `none` = raw JSON (default `single`). */
  envelope?: 'single' | 'paginated' | 'none' | undefined;
}

export function defaultIdempotencyKey(): string {
  const cryptoRef = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (cryptoRef?.randomUUID) return cryptoRef.randomUUID();
  let key = '';
  for (let i = 0; i < 32; i += 1) key += Math.floor(Math.random() * 16).toString(16);
  return `${key.slice(0, 8)}-${key.slice(8, 12)}-4${key.slice(13, 16)}-a${key.slice(17, 20)}-${key.slice(20, 32)}`;
}

export function buildQueryString(query: QueryParams | undefined): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.append(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

/** Encodes one path segment (ids, slugs, share codes). */
export function seg(value: string): string {
  return encodeURIComponent(value);
}

export class HttpClient {
  readonly options: Readonly<ApiClientOptions>;

  constructor(options: ApiClientOptions) {
    this.options = Object.freeze({ ...options });
  }

  get organisationId(): string | null {
    return this.options.organisationId ?? null;
  }

  /** Same configuration, different seller context. */
  withOrganisation(organisationId: string | null): HttpClient {
    return new HttpClient({ ...this.options, organisationId });
  }

  url(path: string, query?: QueryParams): string {
    const base = this.options.baseUrl.replace(/\/+$/, '');
    return `${base}/v1${path}${buildQueryString(query)}`;
  }

  async call<T>(spec: CallSpec, options: RequestOptions = {}): Promise<T> {
    const json = await this.send(spec, options);
    const mode = spec.envelope ?? 'single';
    if (mode === 'none') {
      this.checkResponse(spec, json);
      return json as T;
    }
    const record = json && typeof json === 'object' ? (json as Record<string, unknown>) : {};
    if (mode === 'paginated') {
      const items = Array.isArray(record['data']) ? (record['data'] as unknown[]) : [];
      if (spec.responseSchema) {
        items.forEach((item) => this.checkResponse(spec, item));
      }
      const page = (record['page'] as PageInfo | undefined) ?? { nextCursor: null, hasMore: false, limit: items.length || 1 };
      return { items, page } as T;
    }
    const data = record['data'];
    this.checkResponse(spec, data);
    return data as T;
  }

  private async send(spec: CallSpec, options: RequestOptions): Promise<unknown> {
    let body = spec.body;
    if (spec.requestSchema && body !== undefined && this.options.validateRequests !== false) {
      const parsed = spec.requestSchema.safeParse(body);
      if (!parsed.success) {
        throw validationErrorFromIssues(parsed.error.issues);
      }
      body = parsed.data;
    }

    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(this.options.defaultHeaders ?? {}),
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    if (!options.anonymous && this.options.getAccessToken) {
      const token = await this.options.getAccessToken();
      if (token) headers['Authorization'] = `Bearer ${token}`;
    }
    if (spec.tenant === 'optional') {
      if (this.options.organisationId) headers['X-Organisation-Id'] = this.options.organisationId;
    } else if (spec.tenant) {
      const organisationId = this.options.organisationId;
      if (!organisationId) {
        throw new ApiClientError({
          status: 0,
          code: 'VALIDATION_ERROR',
          message: 'Choose a seller organisation before calling this endpoint.',
        });
      }
      headers['X-Organisation-Id'] = organisationId;
    }
    const deviceId = this.options.getDeviceId?.();
    if (deviceId) headers['X-Device-Id'] = deviceId;
    if (spec.idempotent) {
      headers['Idempotency-Key'] =
        options.idempotencyKey ?? (this.options.generateIdempotencyKey ?? defaultIdempotencyKey)();
    }
    Object.assign(headers, options.headers ?? {});

    const fetchImpl = this.options.fetch ?? globalThis.fetch;
    let response: Response;
    try {
      response = await fetchImpl(this.url(spec.path, spec.query), {
        ...(options.fetchInit ?? {}),
        method: spec.method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        ...(options.signal ? { signal: options.signal } : {}),
      } as RequestInit);
    } catch (cause) {
      throw new ApiClientError({
        status: 0,
        code: 'SERVICE_UNAVAILABLE',
        message: 'Could not reach HunchLabs. Check your connection and try again.',
        network: true,
        cause,
      });
    }

    const headerRequestId = response.headers.get('x-request-id');
    if (response.status === 204) {
      if (!response.ok) throw parseErrorBody(response.status, null, headerRequestId);
      return undefined;
    }
    const text = await response.text();
    let json: unknown = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        if (response.ok) {
          throw new ApiClientError({
            status: response.status,
            code: 'INTERNAL_ERROR',
            message: 'The API returned a response that is not JSON.',
            requestId: headerRequestId,
          });
        }
        json = null;
      }
    }
    if (!response.ok) {
      throw parseErrorBody(response.status, json, headerRequestId);
    }
    return json;
  }

  private checkResponse(spec: CallSpec, data: unknown): void {
    const mode = this.options.validateResponses ?? 'off';
    if (mode === 'off' || !spec.responseSchema || data === undefined) return;
    const parsed = spec.responseSchema.safeParse(data);
    if (parsed.success) return;
    const issue: ResponseValidationIssue = {
      method: spec.method,
      path: spec.path,
      issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })),
    };
    if (mode === 'strict') {
      throw new ApiClientError({
        status: 0,
        code: 'INTERNAL_ERROR',
        message: `Response for ${spec.method} ${spec.path} does not match the contract.`,
        fieldErrors: parsed.error.issues.map((i) => ({ path: i.path.join('.'), code: i.code, message: i.message })),
      });
    }
    if (this.options.onResponseValidationIssue) {
      this.options.onResponseValidationIssue(issue);
    } else if (typeof console !== 'undefined') {
      console.warn('[api-client] response does not match contract', issue);
    }
  }
}

import { describe, expect, it, vi } from 'vitest';
import {
  ApiClientError,
  createApiClient,
  hasErrorCode,
  isApiClientError,
  isMockPaymentProvider,
  isStepUpRequired,
  normaliseCheckoutResponse,
  resolveApiBaseUrl,
  stepUpDetails,
  uploadFile,
  checkUploadable,
  buildQueryString,
} from '../src/index.js';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const BATCH_ID = '22222222-2222-4222-8222-222222222222';
const TIER_ID = '33333333-3333-4333-8333-333333333333';
const ADDRESS_ID = '44444444-4444-4444-8444-444444444444';
const TERMS_ID = '55555555-5555-4555-8555-555555555555';

interface Recorded {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

function mockFetch(responder: (req: Recorded) => { status?: number; body?: unknown; text?: string; headers?: Record<string, string> }) {
  const calls: Recorded[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((value, key) => {
      headers[key] = value;
    });
    const rawBody = init?.body;
    const req: Recorded = {
      url: String(input),
      method: init?.method ?? 'GET',
      headers,
      body: typeof rawBody === 'string' ? JSON.parse(rawBody) : rawBody,
    };
    calls.push(req);
    const res = responder(req);
    const status = res.status ?? 200;
    const text = res.text ?? (res.body === undefined ? '' : JSON.stringify(res.body));
    return new Response(status === 204 ? null : text, { status, headers: res.headers ?? { 'content-type': 'application/json' } });
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

describe('HttpClient transport', () => {
  it('prefixes /v1, injects the bearer token, device id and builds the query string', async () => {
    const { fn, calls } = mockFetch(() => ({ body: { data: [], page: { nextCursor: null, hasMore: false, limit: 20 }, requestId: 'r1' } }));
    const api = createApiClient({
      baseUrl: 'http://api.test/',
      getAccessToken: async () => 'tok_123',
      getDeviceId: () => '66666666-6666-4666-8666-666666666666',
      organisationId: ORG_ID,
      fetch: fn,
    });
    const page = await api.batches.batches({ limit: 10, status: 'LIVE' });
    expect(page.items).toEqual([]);
    expect(page.page.hasMore).toBe(false);
    expect(calls[0]?.url).toBe('http://api.test/v1/batches?limit=10&status=LIVE');
    expect(calls[0]?.headers['authorization']).toBe('Bearer tok_123');
    expect(calls[0]?.headers['x-organisation-id']).toBe(ORG_ID);
    expect(calls[0]?.headers['x-device-id']).toBe('66666666-6666-4666-8666-666666666666');
    expect(calls[0]?.headers['content-type']).toBeUndefined();
  });

  it('unwraps the single-resource envelope', async () => {
    const { fn } = mockFetch(() => ({ body: { data: { slug: 'kora', available: true, reason: null, suggestions: [] }, requestId: 'r2' } }));
    const api = createApiClient({ baseUrl: 'http://api.test', fetch: fn });
    await expect(api.sellers.slugAvailability('kora')).resolves.toEqual({ slug: 'kora', available: true, reason: null, suggestions: [] });
  });

  it('fails fast on seller routes without an organisation and never calls fetch', async () => {
    const { fn, calls } = mockFetch(() => ({ body: { data: null } }));
    const api = createApiClient({ baseUrl: 'http://api.test', fetch: fn });
    await expect(api.sellers.profile()).rejects.toMatchObject({ code: 'VALIDATION_ERROR', status: 0 });
    expect(calls).toHaveLength(0);
  });

  it('withOrganisation binds a new seller context without mutating the original', async () => {
    const { fn, calls } = mockFetch(() => ({ body: { data: {}, requestId: 'r' } }));
    const api = createApiClient({ baseUrl: 'http://api.test', fetch: fn });
    await api.withOrganisation(ORG_ID).sellers.verification();
    expect(calls[0]?.headers['x-organisation-id']).toBe(ORG_ID);
    expect(api.http.organisationId).toBeNull();
  });

  it('sends public reads anonymously even when a token is available', async () => {
    const { fn, calls } = mockFetch(() => ({ body: { data: {}, requestId: 'r' } }));
    const api = createApiClient({ baseUrl: 'http://api.test', fetch: fn, getAccessToken: () => 'tok' });
    await api.storefront.batchByCode('AbCd1234', { fetchInit: { next: { revalidate: 300, tags: ['batch:AbCd1234'] } } });
    expect(calls[0]?.url).toBe('http://api.test/v1/public/b/AbCd1234');
    expect(calls[0]?.headers['authorization']).toBeUndefined();
  });

  it('validates request bodies against the contract before sending', async () => {
    const { fn, calls } = mockFetch(() => ({ body: { data: {} } }));
    const api = createApiClient({ baseUrl: 'http://api.test', fetch: fn, organisationId: ORG_ID });
    const error = await api.sellers
      .createPayoutAccount({ accountHolderName: 'Kora Foods', accountNumber: '12', ifsc: 'bad' })
      .catch((e: unknown) => e);
    expect(isApiClientError(error)).toBe(true);
    const apiError = error as ApiClientError;
    expect(apiError.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(apiError.fieldErrorMap())).toEqual(expect.arrayContaining(['accountNumber', 'ifsc']));
    expect(calls).toHaveLength(0);
  });

  it('sends the parsed body (defaults applied) and an Idempotency-Key on 🔑 commands', async () => {
    const { fn, calls } = mockFetch(() => ({ body: { data: { preorder: { id: 'p' }, providerCheckout: null, reservationExpiresAt: null } } }));
    const api = createApiClient({ baseUrl: 'http://api.test', fetch: fn, generateIdempotencyKey: () => 'generated-key' });
    const body = {
      batchId: BATCH_ID,
      termsVersionId: TERMS_ID,
      items: [{ tierId: TIER_ID, quantity: 2 }],
      addressId: ADDRESS_ID,
      confirmTotalMinor: 98_000,
    };
    await api.checkout.createPreorder(body);
    await api.checkout.createPreorder(body, { idempotencyKey: 'retry-key' });
    expect(calls[0]?.headers['idempotency-key']).toBe('generated-key');
    expect(calls[1]?.headers['idempotency-key']).toBe('retry-key');
    expect(calls[0]?.headers['content-type']).toBe('application/json');
    expect(calls[0]?.body).toEqual(body);
  });

  it('does not send Idempotency-Key on ordinary commands', async () => {
    const { fn, calls } = mockFetch(() => ({ body: { data: {} } }));
    const api = createApiClient({ baseUrl: 'http://api.test', fetch: fn, organisationId: ORG_ID });
    await api.batches.pause(BATCH_ID, { reason: 'Supplier delay' });
    expect(calls[0]?.headers['idempotency-key']).toBeUndefined();
  });
});

describe('error envelopes', () => {
  it('parses code, message, field errors, details and request id', async () => {
    const { fn } = mockFetch(() => ({
      status: 409,
      body: {
        error: {
          code: 'TOTAL_MISMATCH',
          message: 'The total changed.',
          fieldErrors: [{ path: 'confirmTotalMinor', code: 'mismatch', message: 'Expected 98000' }],
          details: { expectedTotalMinor: 98_000 },
        },
        requestId: 'req_abc',
      },
    }));
    const api = createApiClient({ baseUrl: 'http://api.test', fetch: fn });
    const error = (await api.checkout
      .quote({ batchId: BATCH_ID, termsVersionId: TERMS_ID, items: [{ tierId: TIER_ID, quantity: 1 }], addressId: ADDRESS_ID })
      .catch((e: unknown) => e)) as ApiClientError;
    expect(error).toBeInstanceOf(ApiClientError);
    expect(error.status).toBe(409);
    expect(error.code).toBe('TOTAL_MISMATCH');
    expect(error.message).toBe('The total changed.');
    expect(error.requestId).toBe('req_abc');
    expect(error.details).toEqual({ expectedTotalMinor: 98_000 });
    expect(error.fieldErrorMap()).toEqual({ confirmTotalMinor: 'Expected 98000' });
    expect(hasErrorCode(error, 'TOTAL_MISMATCH', 'TERMS_VERSION_MISMATCH')).toBe(true);
    expect(error.toEnvelope().error.code).toBe('TOTAL_MISMATCH');
  });

  it('falls back to the status mapping for non-envelope bodies and unknown codes', async () => {
    let call = 0;
    const { fn } = mockFetch(() => {
      call += 1;
      if (call === 1) return { status: 502, text: '<html>Bad gateway</html>', headers: { 'x-request-id': 'req_hdr' } };
      return { status: 404, body: { error: { code: 'SOMETHING_NEW', message: 'Gone' }, requestId: 'r' } };
    });
    const api = createApiClient({ baseUrl: 'http://api.test', fetch: fn });
    const first = (await api.identity.me().catch((e: unknown) => e)) as ApiClientError;
    expect(first.code).toBe('UPSTREAM_ERROR');
    expect(first.requestId).toBe('req_hdr');
    const second = (await api.identity.me().catch((e: unknown) => e)) as ApiClientError;
    expect(second.code).toBe('NOT_FOUND');
    expect(second.message).toBe('Gone');
  });

  it('wraps network failures as SERVICE_UNAVAILABLE', async () => {
    const fn = vi.fn(async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    const api = createApiClient({ baseUrl: 'http://api.test', fetch: fn });
    const error = (await api.identity.me().catch((e: unknown) => e)) as ApiClientError;
    expect(error.code).toBe('SERVICE_UNAVAILABLE');
    expect(error.network).toBe(true);
    expect(error.status).toBe(0);
  });

  it('recognises step-up responses and their details', async () => {
    const { fn } = mockFetch(() => ({
      status: 401,
      body: { error: { code: 'STEP_UP_REQUIRED', message: 'Verify again', details: { requiredAal: 'aal2', maxAgeSec: 300 } }, requestId: 'r' },
    }));
    const api = createApiClient({ baseUrl: 'http://api.test', fetch: fn, organisationId: ORG_ID });
    const error = await api.dispatch.requestExport('77777777-7777-4777-8777-777777777777', 'csv').catch((e: unknown) => e);
    expect(isStepUpRequired(error)).toBe(true);
    expect(stepUpDetails(error as ApiClientError)).toEqual({ requiredAal: 'aal2', maxAgeSec: 300 });
  });

  it('handles 204 responses', async () => {
    const { fn, calls } = mockFetch(() => ({ status: 204 }));
    const api = createApiClient({ baseUrl: 'http://api.test', fetch: fn, organisationId: ORG_ID });
    await expect(api.catalog.deleteMedia('99999999-9999-4999-8999-999999999999', '88888888-8888-4888-8888-888888888888')).resolves.toBeUndefined();
    expect(calls[0]?.method).toBe('DELETE');
    expect(calls[0]?.url).toBe('http://api.test/v1/products/99999999-9999-4999-8999-999999999999/media/88888888-8888-4888-8888-888888888888');
  });

  it('nests media and variant edits under the product, as the API serves them', async () => {
    const { fn, calls } = mockFetch(() => ({ status: 404, body: { error: { code: 'NOT_FOUND', message: 'x' }, requestId: 'r' } }));
    const api = createApiClient({ baseUrl: 'http://api.test', fetch: fn, organisationId: ORG_ID });
    const productId = '99999999-9999-4999-8999-999999999999';
    await api.catalog.updateMedia(productId, '88888888-8888-4888-8888-888888888888', { altText: 'Front label' }).catch(() => undefined);
    await api.catalog.updateVariant(productId, '77777777-7777-4777-8777-777777777777', { status: 'DISCONTINUED' }).catch(() => undefined);
    expect(calls.map((call) => `${call.method} ${new URL(call.url).pathname}`)).toEqual([
      `PATCH /v1/products/${productId}/media/88888888-8888-4888-8888-888888888888`,
      `PATCH /v1/products/${productId}/variants/77777777-7777-4777-8777-777777777777`,
    ]);
  });
});

describe('response validation', () => {
  it('strict mode rejects responses that break the contract', async () => {
    const { fn } = mockFetch(() => ({ body: { data: { slug: 'kora' }, requestId: 'r' } }));
    const api = createApiClient({ baseUrl: 'http://api.test', fetch: fn, validateResponses: 'strict' });
    await expect(api.sellers.slugAvailability('kora')).rejects.toMatchObject({ code: 'INTERNAL_ERROR' });
  });

  it('warn mode reports the issue and still returns the data', async () => {
    const { fn } = mockFetch(() => ({ body: { data: { slug: 'kora' }, requestId: 'r' } }));
    const onIssue = vi.fn();
    const api = createApiClient({ baseUrl: 'http://api.test', fetch: fn, validateResponses: 'warn', onResponseValidationIssue: onIssue });
    await expect(api.sellers.slugAvailability('kora')).resolves.toEqual({ slug: 'kora' });
    expect(onIssue).toHaveBeenCalledWith(expect.objectContaining({ method: 'GET', path: '/organisations/slug-availability' }));
  });
});

describe('checkout payment helpers', () => {
  it('normalises the contract shape (providerCheckout)', () => {
    const result = normaliseCheckoutResponse({
      preorder: { id: 'p1' },
      providerCheckout: {
        provider: 'razorpay',
        providerOrderId: 'order_1',
        keyId: 'rzp_test',
        amountMinor: 98_000,
        currency: 'INR',
        description: 'HunchLabs · Batch #1',
        receipt: 'HL-PO-26-000001',
        prefill: { contactE164: '+919876543210' },
        expiresAt: '2027-01-10T10:15:00.000Z',
      },
      reservationExpiresAt: '2027-01-10T10:15:00.000Z',
    });
    expect(result.payment).toMatchObject({ provider: 'razorpay', providerOrderId: 'order_1', keyId: 'rzp_test', amountMinor: 98_000 });
    expect(result.payment?.prefill).toEqual({ contactE164: '+919876543210' });
    expect(result.reservationExpiresAt).toBe('2027-01-10T10:15:00.000Z');
  });

  it('normalises the slim money-module shape (payment) and null payments', () => {
    const slim = normaliseCheckoutResponse({ preorder: { id: 'p1' }, payment: { provider: 'mock', providerOrderId: 'mock_1', amountMinor: 500, currency: 'INR' } });
    expect(slim.payment).toMatchObject({ provider: 'mock', providerOrderId: 'mock_1', keyId: null, expiresAt: null });
    expect(isMockPaymentProvider(slim.payment?.provider ?? '')).toBe(true);
    expect(isMockPaymentProvider('razorpay')).toBe(false);
    expect(normaliseCheckoutResponse({ preorder: { id: 'p1' }, providerCheckout: null }).payment).toBeNull();
  });

  it('completes a mock payment with or without the envelope', async () => {
    let call = 0;
    const { fn, calls } = mockFetch(() => {
      call += 1;
      const triple = { providerOrderId: 'mock_1', providerPaymentId: 'pay_1', signature: 'sig' };
      return { body: call === 1 ? { data: triple, requestId: 'r' } : triple };
    });
    const api = createApiClient({ baseUrl: 'http://api.test', fetch: fn });
    await expect(api.checkout.completeMockPayment('mock_1', 'success')).resolves.toEqual({
      providerOrderId: 'mock_1',
      providerPaymentId: 'pay_1',
      signature: 'sig',
    });
    await expect(api.checkout.completeMockPayment('mock_1', 'failure')).resolves.toMatchObject({ providerPaymentId: 'pay_1' });
    expect(calls[0]?.url).toBe('http://api.test/v1/dev/mock-payments/mock_1/complete');
    expect(calls[1]?.body).toEqual({ outcome: 'failure' });
  });
});

describe('uploads', () => {
  const file = {
    name: 'label-front.png',
    type: 'image/png',
    size: 3,
    arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
  };

  it('hashes the file, PUTs to storage without the bearer token and completes the upload', async () => {
    const { fn, calls } = mockFetch((req) => {
      if (req.url.endsWith('/v1/uploads')) {
        return {
          body: {
            data: {
              assetId: '99999999-9999-4999-8999-999999999999',
              uploadUrl: 'https://storage.test/put/abc',
              method: 'PUT',
              headers: { 'content-type': 'image/png' },
              expiresAt: '2027-01-01T00:00:00.000Z',
              visibility: 'PUBLIC',
            },
          },
        };
      }
      if (req.url.startsWith('https://storage.test')) return { status: 200, text: '' };
      return { body: { data: { id: '99999999-9999-4999-8999-999999999999', scanStatus: 'PENDING' } } };
    });
    const api = createApiClient({ baseUrl: 'http://api.test', fetch: fn, getAccessToken: () => 'tok', organisationId: ORG_ID });
    const asset = await uploadFile(api.catalog, file, 'LABEL', { fetch: fn });
    expect(asset).toMatchObject({ id: '99999999-9999-4999-8999-999999999999' });
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'POST http://api.test/v1/uploads',
      'PUT https://storage.test/put/abc',
      'POST http://api.test/v1/uploads/99999999-9999-4999-8999-999999999999/complete',
    ]);
    // sha256 of bytes [1,2,3]
    expect((calls[0]?.body as { sha256: string }).sha256).toBe('039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81');
    expect(calls[0]?.headers['x-organisation-id']).toBe(ORG_ID);
    expect(calls[1]?.headers['authorization']).toBeUndefined();
  });

  it('rejects unsupported files before calling the API', async () => {
    expect(checkUploadable({ type: 'image/gif', size: 10 }, 'PRODUCT_MEDIA')).toMatch(/not supported/);
    expect(checkUploadable({ type: 'application/pdf', size: 10 }, 'PRODUCT_MEDIA')).toMatch(/PDF/);
    expect(checkUploadable({ type: 'application/pdf', size: 10 }, 'KYB_DOC')).toBeNull();
    expect(checkUploadable({ type: 'image/png', size: 11 * 1024 * 1024 }, 'LABEL')).toMatch(/larger than 10 MB/);
    const { fn, calls } = mockFetch(() => ({ body: {} }));
    const api = createApiClient({ baseUrl: 'http://api.test', fetch: fn });
    await expect(uploadFile(api.catalog, { ...file, type: 'image/gif' }, 'PRODUCT_MEDIA')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(calls).toHaveLength(0);
  });
});

describe('helpers', () => {
  it('resolves the API base URL for server and browser', () => {
    expect(resolveApiBaseUrl({ server: true, internalBaseUrl: 'http://api.internal:8080/', publicBaseUrl: 'https://api.x' })).toBe(
      'http://api.internal:8080',
    );
    expect(resolveApiBaseUrl({ server: false, internalBaseUrl: 'http://api.internal:8080', publicBaseUrl: 'https://api.x' })).toBe(
      'https://api.x',
    );
    expect(resolveApiBaseUrl({ server: true })).toBe('http://localhost:4000');
  });

  it('skips empty query values', () => {
    expect(buildQueryString({ a: 1, b: undefined, c: null, d: '', e: false })).toBe('?a=1&e=false');
    expect(buildQueryString({})).toBe('');
  });
});

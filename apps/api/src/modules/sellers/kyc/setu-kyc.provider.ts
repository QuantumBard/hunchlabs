import type { KycCheckKind, KycProviderPort } from '@hunchlabs/application';

type KycResult = Awaited<ReturnType<KycProviderPort['verify']>>;

/** Setu credentials packed into KYC_PROVIDER_API_KEY as `clientId:clientSecret:productInstanceId`. */
export interface SetuCredentials {
  clientId: string;
  clientSecret: string;
  productInstanceId: string;
}

export function parseSetuCredentials(apiKey: string | undefined): SetuCredentials | null {
  if (!apiKey) return null;
  const [clientId, clientSecret, productInstanceId] = apiKey.split(':');
  return clientId && clientSecret && productInstanceId ? { clientId, clientSecret, productInstanceId } : null;
}

const ENDPOINTS: Partial<Record<KycCheckKind, string>> = {
  PAN: '/api/verify/pan',
  GSTIN: '/api/verify/gst',
  BANK_ACCOUNT: '/api/verify/ban',
};

/**
 * Setu Data Gateway adapter (Plan 02 §3.7) — skeleton written against Setu's documented
 * "verify" APIs; selected only with KYC_PROVIDER=setu and never exercised in tests or local
 * dev. Raw identifiers are sent to the provider but never returned in `summary`.
 */
export class SetuKycProvider implements KycProviderPort {
  readonly provider = 'setu';

  constructor(
    private readonly credentials: SetuCredentials | null,
    private readonly baseUrl = 'https://dg.setu.co',
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async verify(input: { kind: KycCheckKind; payload: Record<string, string> }): Promise<KycResult> {
    const path = ENDPOINTS[input.kind];
    if (!path) return { status: 'ERROR', providerRef: null, nameMatchScore: null, summary: { error: 'UNSUPPORTED_CHECK' } };
    if (!this.credentials) return { status: 'ERROR', providerRef: null, nameMatchScore: null, summary: { error: 'NOT_CONFIGURED' } };

    const body =
      input.kind === 'PAN'
        ? { pan: input.payload.pan, consent: 'Y', reason: 'Seller KYB on HunchLabs' }
        : input.kind === 'GSTIN'
          ? { gstin: input.payload.gstin }
          : { ifsc: input.payload.ifsc, accountNumber: input.payload.accountNumber };

    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-client-id': this.credentials.clientId,
          'x-client-secret': this.credentials.clientSecret,
          'x-product-instance-id': this.credentials.productInstanceId,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      return { status: 'ERROR', providerRef: null, nameMatchScore: null, summary: { error: 'PROVIDER_UNREACHABLE' } };
    }
    const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    const providerRef = typeof json.id === 'string' ? json.id : null;
    if (!response.ok) {
      return { status: 'ERROR', providerRef, nameMatchScore: null, summary: { error: 'PROVIDER_ERROR', httpStatus: response.status } };
    }
    const verified = json.verification === 'success';
    const data = (json.data ?? {}) as Record<string, unknown>;
    const registeredName =
      typeof data.full_name === 'string' ? data.full_name : typeof data.name === 'string' ? data.name : undefined;
    const expected = input.payload.name ?? input.payload.legalName;
    const score = registeredName && expected ? tokenSimilarityScore(registeredName, expected) : null;
    const status: KycResult['status'] = !verified ? 'FAILED' : score !== null && score < 85 ? 'MISMATCH' : 'PASSED';
    return {
      status,
      providerRef,
      nameMatchScore: score,
      summary: {
        verification: verified ? 'success' : 'failed',
        ...(typeof data.aadhaar_seeding_status === 'string' ? { aadhaarSeeding: data.aadhaar_seeding_status } : {}),
        ...(typeof data.status === 'string' ? { registryStatus: data.status } : {}),
        ...(score !== null ? { nameMatchScore: score } : {}),
      },
    };
  }
}

/** Order-insensitive token overlap (0–100), used when a provider returns a name without a score. */
export function tokenSimilarityScore(a: string, b: string): number {
  const tokens = (value: string) =>
    new Set(
      value
        .toUpperCase()
        .replace(/[^A-Z0-9 ]/g, ' ')
        .split(/\s+/)
        .filter((token) => token.length > 0 && !['PVT', 'PRIVATE', 'LTD', 'LIMITED', 'LLP', 'M/S', 'MS'].includes(token)),
    );
  const left = tokens(a);
  const right = tokens(b);
  if (left.size === 0 || right.size === 0) return 0;
  let common = 0;
  for (const token of left) if (right.has(token)) common += 1;
  return Math.round((2 * common * 100) / (left.size + right.size));
}

/** KYC_PROVIDER=cashfree is reserved in config but has no adapter yet: every call returns ERROR. */
export class UnavailableKycProvider implements KycProviderPort {
  constructor(readonly provider: string) {}

  async verify(): Promise<KycResult> {
    return { status: 'ERROR', providerRef: null, nameMatchScore: null, summary: { error: 'PROVIDER_NOT_IMPLEMENTED' } };
  }
}

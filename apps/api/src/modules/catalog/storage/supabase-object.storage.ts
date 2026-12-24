import type { PrivateDocumentStoragePort, SignedDownload, SignedUpload, StoredObjectInfo } from './storage.ports';

export interface SupabaseStorageOptions {
  /** Project URL, e.g. `https://<ref>.supabase.co`. */
  url: string;
  /** Server-only secret key (never sent to browsers, Plan 01 X-6). */
  secretKey: string;
  bucket: string;
}

/**
 * Supabase Storage private-bucket adapter (skeleton against the documented Storage REST API:
 * `POST /storage/v1/object/upload/sign/{bucket}/{path}`, `POST /storage/v1/object/sign/{bucket}/{path}`,
 * `GET /storage/v1/object/info/{bucket}/{path}`). Selected only in hosted environments; never
 * exercised in local dev or tests. The bucket must be private with no anon/authenticated policies.
 */
export class SupabaseObjectStorage implements PrivateDocumentStoragePort {
  readonly provider = 'supabase_storage' as const;
  readonly bucket: string;

  constructor(
    private readonly options: SupabaseStorageOptions,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    this.bucket = options.bucket;
  }

  async createSignedUploadUrl(input: { storageKey: string; mimeType: string; expiresInSec: number }): Promise<SignedUpload> {
    const json = await this.call<{ url?: string }>('POST', `/object/upload/sign/${this.bucket}/${input.storageKey}`, {});
    if (!json.url) throw new Error('Supabase Storage returned no signed upload URL');
    return {
      uploadUrl: `${this.base()}/storage/v1${json.url}`,
      headers: { 'content-type': input.mimeType, 'x-upsert': 'false' },
      // Supabase signed upload URLs are valid for 2 hours; the API enforces its own shorter window on completion.
      expiresAt: new Date(Date.now() + input.expiresInSec * 1000),
    };
  }

  async createSignedDownloadUrl(storageKey: string, ttlSeconds: number): Promise<SignedDownload> {
    const json = await this.call<{ signedURL?: string }>('POST', `/object/sign/${this.bucket}/${storageKey}`, { expiresIn: ttlSeconds });
    if (!json.signedURL) throw new Error('Supabase Storage returned no signed URL');
    return { url: `${this.base()}/storage/v1${json.signedURL}`, expiresAt: new Date(Date.now() + ttlSeconds * 1000) };
  }

  async stat(storageKey: string): Promise<StoredObjectInfo | null> {
    const response = await this.fetchImpl(`${this.base()}/storage/v1/object/info/${this.bucket}/${storageKey}`, {
      headers: this.headers(),
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 404 || response.status === 400) return null;
    if (!response.ok) throw new Error(`Supabase Storage info failed with ${response.status}`);
    const json = (await response.json()) as { size?: number; metadata?: { size?: number } };
    return { sizeBytes: Number(json.size ?? json.metadata?.size ?? 0), sha256: null };
  }

  private async call<T>(method: 'POST', path: string, body: unknown): Promise<T> {
    const response = await this.fetchImpl(`${this.base()}/storage/v1${path}`, {
      method,
      headers: { ...this.headers(), 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Supabase Storage ${path} failed with ${response.status}`);
    return (await response.json()) as T;
  }

  private headers(): Record<string, string> {
    return { authorization: `Bearer ${this.options.secretKey}`, apikey: this.options.secretKey };
  }

  private base(): string {
    return this.options.url.replace(/\/+$/, '');
  }
}

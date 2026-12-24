import { createHash, createHmac } from 'node:crypto';

import type { PublicMediaStoragePort, SignedDownload, SignedUpload, StoredObjectInfo } from './storage.ports';

export interface S3PresignInput {
  method: 'GET' | 'PUT' | 'HEAD';
  /** Full object URL (path-style or virtual-host style), without a query string. */
  url: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** `auto` for Cloudflare R2. */
  region: string;
  expiresInSec: number;
  now?: Date;
}

const encodeRfc3986 = (value: string): string =>
  encodeURIComponent(value).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);

const hmac = (key: Buffer | string, data: string): Buffer => createHmac('sha256', key).update(data, 'utf8').digest();

/**
 * AWS Signature V4 query-string presigning (S3 / R2 compatible), computed locally — no network.
 * Only the `host` header is signed; payload is `UNSIGNED-PAYLOAD`.
 */
export function presignS3Url(input: S3PresignInput): string {
  const url = new URL(input.url);
  const now = input.now ?? new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const scope = `${dateStamp}/${input.region}/s3/aws4_request`;
  const params: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${input.accessKeyId}/${scope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(input.expiresInSec)],
    ['X-Amz-SignedHeaders', 'host'],
  ];
  const canonicalQuery = params
    .map(([key, value]) => [encodeRfc3986(key), encodeRfc3986(value)] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join('&');
  const canonicalUri = url.pathname
    .split('/')
    .map((segment) => encodeRfc3986(decodeURIComponent(segment)))
    .join('/');
  const canonicalRequest = [input.method, canonicalUri, canonicalQuery, `host:${url.host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, createHash('sha256').update(canonicalRequest, 'utf8').digest('hex')].join('\n');
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${input.secretAccessKey}`, dateStamp), input.region), 's3'), 'aws4_request');
  const signature = createHmac('sha256', signingKey).update(stringToSign, 'utf8').digest('hex');
  return `${url.origin}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

export interface R2Options {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  publicBaseUrl: string;
}

/**
 * Cloudflare R2 public-media adapter (S3 API, path-style). Presigning is local; `stat` issues a
 * presigned HEAD (network) and is only reached in hosted environments. R2 does not return a
 * SHA-256 for plain PUTs, so `stat` reports size only.
 */
export class R2ObjectStorage implements PublicMediaStoragePort {
  readonly provider = 'cloudflare_r2' as const;
  readonly bucket: string;

  constructor(
    private readonly options: R2Options,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    this.bucket = options.bucket;
  }

  async createSignedUploadUrl(input: { storageKey: string; mimeType: string; expiresInSec: number }): Promise<SignedUpload> {
    return {
      uploadUrl: this.presign('PUT', input.storageKey, input.expiresInSec),
      headers: { 'content-type': input.mimeType },
      expiresAt: new Date(Date.now() + input.expiresInSec * 1000),
    };
  }

  async createSignedDownloadUrl(storageKey: string, ttlSeconds: number): Promise<SignedDownload> {
    return { url: this.presign('GET', storageKey, ttlSeconds), expiresAt: new Date(Date.now() + ttlSeconds * 1000) };
  }

  publicUrl(storageKey: string): string {
    return `${this.options.publicBaseUrl.replace(/\/+$/, '')}/${storageKey}`;
  }

  async stat(storageKey: string): Promise<StoredObjectInfo | null> {
    const response = await this.fetchImpl(this.presign('HEAD', storageKey, 60), { method: 'HEAD', signal: AbortSignal.timeout(10_000) });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`R2 HEAD failed with ${response.status}`);
    return { sizeBytes: Number(response.headers.get('content-length') ?? 0), sha256: null };
  }

  private presign(method: 'GET' | 'PUT' | 'HEAD', storageKey: string, expiresInSec: number): string {
    return presignS3Url({
      method,
      url: `${this.options.endpoint.replace(/\/+$/, '')}/${this.bucket}/${storageKey}`,
      accessKeyId: this.options.accessKeyId,
      secretAccessKey: this.options.secretAccessKey,
      region: 'auto',
      expiresInSec,
    });
  }
}

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, type ReadStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import type { Readable } from 'node:stream';

import {
  type PublicMediaStoragePort,
  SAFE_STORAGE_KEY,
  type SignedDownload,
  type SignedUpload,
  type StoredObjectInfo,
} from './storage.ports';

export interface LocalStorageOptions {
  rootDir: string;
  /** API origin, e.g. `http://localhost:4000` (routes live under `/v1/dev-storage`). */
  baseUrl: string;
  signingKey: Buffer;
}

export type LocalSignedOp = 'put' | 'get';

/**
 * Filesystem adapter for local dev and tests. Upload/download URLs point at the API's own
 * `/v1/dev-storage/:bucket/:token` routes and carry an HMAC over (op, bucket, key, expiry).
 * The public bucket is readable without a signature, like a CDN.
 */
export class LocalObjectStorage implements PublicMediaStoragePort {
  readonly provider = 'local' as const;

  constructor(
    readonly bucket: string,
    readonly visibility: 'PUBLIC' | 'PRIVATE',
    private readonly options: LocalStorageOptions,
  ) {}

  static tokenFor(storageKey: string): string {
    return Buffer.from(storageKey, 'utf8').toString('base64url');
  }

  static keyFromToken(token: string): string | null {
    const key = Buffer.from(token, 'base64url').toString('utf8');
    return SAFE_STORAGE_KEY.test(key) && !key.includes('..') ? key : null;
  }

  async createSignedUploadUrl(input: { storageKey: string; mimeType: string; expiresInSec: number }): Promise<SignedUpload> {
    const expiresAt = new Date(Date.now() + input.expiresInSec * 1000);
    return {
      uploadUrl: this.signedUrl('put', input.storageKey, expiresAt),
      headers: { 'content-type': input.mimeType },
      expiresAt,
    };
  }

  async createSignedDownloadUrl(storageKey: string, ttlSeconds: number): Promise<SignedDownload> {
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
    return { url: this.signedUrl('get', storageKey, expiresAt), expiresAt };
  }

  publicUrl(storageKey: string): string {
    return `${this.base()}/v1/dev-storage/${this.bucket}/${LocalObjectStorage.tokenFor(storageKey)}`;
  }

  async stat(storageKey: string): Promise<StoredObjectInfo | null> {
    const path = this.pathFor(storageKey);
    if (!existsSync(path)) return null;
    const info = await stat(path);
    const hash = createHash('sha256');
    await new Promise<void>((resolveHash, reject) => {
      createReadStream(path)
        .on('data', (chunk) => hash.update(chunk))
        .on('end', () => resolveHash())
        .on('error', reject);
    });
    return { sizeBytes: info.size, sha256: hash.digest('hex') };
  }

  /** Verifies a URL produced by `signedUrl` (constant-time compare, not expired). */
  verify(op: LocalSignedOp, storageKey: string, expiresEpochSec: number, signature: string): boolean {
    if (!Number.isFinite(expiresEpochSec) || expiresEpochSec * 1000 < Date.now()) return false;
    const expected = Buffer.from(this.signature(op, storageKey, expiresEpochSec));
    const given = Buffer.from(signature);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  /** Streams an upload to disk, aborting above `maxBytes`. Returns the stored size. */
  async write(storageKey: string, body: Readable, maxBytes: number): Promise<number> {
    const path = this.pathFor(storageKey);
    await mkdir(dirname(path), { recursive: true });
    const partial = `${path}.partial`;
    let size = 0;
    await new Promise<void>((resolveWrite, reject) => {
      const out = createWriteStream(partial);
      body.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxBytes) {
          body.unpipe(out);
          out.destroy();
          reject(new Error('PAYLOAD_TOO_LARGE'));
        }
      });
      body.on('error', reject);
      out.on('error', reject);
      out.on('finish', () => resolveWrite());
      body.pipe(out);
    }).catch(async (error: unknown) => {
      await rm(partial, { force: true });
      throw error;
    });
    await rename(partial, path);
    return size;
  }

  openRead(storageKey: string): ReadStream | null {
    const path = this.pathFor(storageKey);
    return existsSync(path) ? createReadStream(path) : null;
  }

  private signedUrl(op: LocalSignedOp, storageKey: string, expiresAt: Date): string {
    const exp = Math.floor(expiresAt.getTime() / 1000);
    const sig = this.signature(op, storageKey, exp);
    return `${this.base()}/v1/dev-storage/${this.bucket}/${LocalObjectStorage.tokenFor(storageKey)}?op=${op}&exp=${exp}&sig=${sig}`;
  }

  private signature(op: LocalSignedOp, storageKey: string, exp: number): string {
    return createHmac('sha256', this.options.signingKey).update(`${op}\n${this.bucket}\n${storageKey}\n${exp}`).digest('base64url');
  }

  private base(): string {
    return this.options.baseUrl.replace(/\/+$/, '');
  }

  private pathFor(storageKey: string): string {
    if (!SAFE_STORAGE_KEY.test(storageKey) || storageKey.includes('..')) throw new Error('Unsafe storage key');
    const root = resolve(this.options.rootDir, this.bucket);
    const path = resolve(root, storageKey);
    if (!path.startsWith(root + sep)) throw new Error('Unsafe storage key');
    return join(path);
  }
}

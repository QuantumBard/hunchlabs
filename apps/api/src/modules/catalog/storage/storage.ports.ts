/**
 * Object storage ports (Plan 02 §4.6; Plan 01 X-6).
 * - Public catalogue media (product images, label artwork, batch updates) → Cloudflare R2 behind
 *   a CDN (`PublicMediaStoragePort`).
 * - Private documents (KYB, POD, grievance evidence) → Supabase Storage private bucket
 *   (`PrivateDocumentStoragePort`), reachable only through short-lived URLs the API signs; the
 *   service key never reaches a browser.
 * Local dev and tests use `LocalObjectStorage` (filesystem + HMAC-signed URLs served by the
 * API's dev-storage routes). Real adapters are selected only in hosted environments.
 */

export type StorageProviderName = 'local' | 'cloudflare_r2' | 'supabase_storage';

export interface SignedUpload {
  uploadUrl: string;
  /** Headers the client must send with the PUT. */
  headers: Record<string, string>;
  expiresAt: Date;
}

export interface SignedDownload {
  url: string;
  expiresAt: Date;
}

export interface StoredObjectInfo {
  sizeBytes: number;
  /** Lower-case hex when the backend can report it; null when it cannot (verify elsewhere). */
  sha256: string | null;
}

export interface ObjectStoragePort {
  readonly provider: StorageProviderName;
  readonly bucket: string;
  createSignedUploadUrl(input: { storageKey: string; mimeType: string; sizeBytes: number; sha256: string; expiresInSec: number }): Promise<SignedUpload>;
  createSignedDownloadUrl(storageKey: string, ttlSeconds: number): Promise<SignedDownload>;
  /** Null when the object does not exist (upload not done yet). */
  stat(storageKey: string): Promise<StoredObjectInfo | null>;
}

export interface PublicMediaStoragePort extends ObjectStoragePort {
  /** Stable CDN URL (only rendered once the asset is CLEAN and approved). */
  publicUrl(storageKey: string): string;
}

export type PrivateDocumentStoragePort = ObjectStoragePort;

export const PUBLIC_MEDIA_STORAGE = Symbol('PUBLIC_MEDIA_STORAGE');
export const PRIVATE_DOCUMENT_STORAGE = Symbol('PRIVATE_DOCUMENT_STORAGE');
/** Root directory of the local adapter (overridable in tests). */
export const LOCAL_STORAGE_ROOT = Symbol('LOCAL_STORAGE_ROOT');

/** Upload URLs live 15 minutes; private download URLs at most 5 minutes (contracts `signedAssetUrlSchema`). */
export const UPLOAD_URL_TTL_SEC = 15 * 60;
export const PRIVATE_URL_TTL_SEC = 5 * 60;

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'application/pdf': 'pdf',
};

export function extensionFor(mimeType: string): string {
  return EXTENSIONS[mimeType] ?? 'bin';
}

export function mimeTypeForKey(storageKey: string): string {
  const extension = storageKey.split('.').pop() ?? '';
  const match = Object.entries(EXTENSIONS).find(([, ext]) => ext === extension);
  return match?.[0] ?? 'application/octet-stream';
}

/** `org/<orgId>/<purpose>/<assetId>.<ext>`: no user-controlled path segments. */
export function storageKeyFor(input: { organisationId: string | null; purpose: string; assetId: string; mimeType: string }): string {
  const owner = input.organisationId ? `org/${input.organisationId}` : 'platform';
  return `${owner}/${input.purpose.toLowerCase()}/${input.assetId}.${extensionFor(input.mimeType)}`;
}

export const SAFE_STORAGE_KEY = /^[a-z0-9][a-z0-9/_.-]{0,500}$/;

import {
  UPLOAD_MIME_ALLOW_LIST,
  uploadLimitBytesFor,
  type AssetDto,
  type ClientUploadPurpose,
  type UploadMimeType,
} from '@hunchlabs/contracts';
import type { CatalogApi } from './areas/catalog.js';
import { ApiClientError } from './core/errors.js';

/** A browser `File`/`Blob` or anything with the same shape (tests). */
export interface UploadableFile {
  readonly name?: string;
  readonly type: string;
  readonly size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}

const ALL_MIME_TYPES: readonly string[] = [
  ...UPLOAD_MIME_ALLOW_LIST.image,
  ...UPLOAD_MIME_ALLOW_LIST.video,
  ...UPLOAD_MIME_ALLOW_LIST.pdf,
];

export function isAllowedUploadMime(mimeType: string): mimeType is UploadMimeType {
  return ALL_MIME_TYPES.includes(mimeType);
}

/** Client-side pre-check mirroring `createUploadIntentSchema` (type allow-list, size limit, no PDF media). */
export function checkUploadable(file: Pick<UploadableFile, 'type' | 'size'>, purpose: ClientUploadPurpose): string | null {
  if (!isAllowedUploadMime(file.type)) return 'This file type is not supported. Use JPG, PNG, WebP, AVIF, MP4, WebM or PDF.';
  if (file.size <= 0) return 'The file is empty.';
  if (file.size > uploadLimitBytesFor(file.type)) {
    const mb = Math.round(uploadLimitBytesFor(file.type) / (1024 * 1024));
    return `The file is larger than ${mb} MB.`;
  }
  if ((purpose === 'PRODUCT_MEDIA' || purpose === 'BATCH_UPDATE') && file.type === 'application/pdf') {
    return 'PDFs cannot be used as product media.';
  }
  return null;
}

/** Lower-case hex SHA-256 using WebCrypto (browsers and Node ≥ 20). */
export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const subtle = (globalThis as { crypto?: { subtle?: SubtleCrypto } }).crypto?.subtle;
  if (!subtle) throw new Error('WebCrypto is not available in this environment.');
  const digest = await subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export interface UploadFileOptions {
  /** Fetch used for the storage PUT (defaults to the global fetch). */
  fetch?: typeof fetch | undefined;
  signal?: AbortSignal | undefined;
}

/**
 * Upload pipeline (Plan 02 §4.6): `POST /uploads` → signed PUT to storage → `POST /uploads/:id/complete`.
 * The PUT goes to the storage provider, never with the API's bearer token.
 */
export async function uploadFile(
  catalog: Pick<CatalogApi, 'createUploadIntent' | 'completeUpload'>,
  file: UploadableFile,
  purpose: ClientUploadPurpose,
  options: UploadFileOptions = {},
): Promise<AssetDto> {
  const problem = checkUploadable(file, purpose);
  if (problem) {
    throw new ApiClientError({ status: 0, code: 'VALIDATION_ERROR', message: problem, fieldErrors: [{ path: 'file', code: 'invalid', message: problem }] });
  }
  const bytes = await file.arrayBuffer();
  const sha256 = await sha256Hex(bytes);
  const intent = await catalog.createUploadIntent(
    {
      purpose,
      mimeType: file.type as UploadMimeType,
      sizeBytes: file.size,
      sha256,
      ...(file.name ? { fileName: file.name.slice(0, 200) } : {}),
    },
    { signal: options.signal },
  );
  const fetchImpl = options.fetch ?? globalThis.fetch;
  let response: Response;
  try {
    response = await fetchImpl(intent.uploadUrl, {
      method: intent.method,
      headers: intent.headers,
      body: new Uint8Array(bytes),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (cause) {
    throw new ApiClientError({
      status: 0,
      code: 'UPSTREAM_ERROR',
      message: 'The file could not be uploaded. Check your connection and try again.',
      network: true,
      cause,
    });
  }
  if (!response.ok) {
    throw new ApiClientError({
      status: response.status,
      code: 'UPSTREAM_ERROR',
      message: `Storage rejected the upload (${response.status}).`,
    });
  }
  return catalog.completeUpload(intent.assetId, { signal: options.signal });
}

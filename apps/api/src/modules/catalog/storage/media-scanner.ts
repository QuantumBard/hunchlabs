/**
 * Media scan hook (Plan 02 §4.6: malware scan + image derivatives after upload). The API calls
 * the scanner when an upload completes; the stub decides synchronously. A real scanner enqueues
 * a worker job and writes `assets.scan_status` when it finishes — the port is the same.
 */
export interface MediaScanInput {
  assetId: string;
  storageKey: string;
  mimeType: string;
  sha256: string;
  sizeBytes: number;
}

export interface MediaScanResult {
  status: 'CLEAN' | 'QUARANTINED' | 'FAILED' | 'PENDING';
  reason?: string;
}

export interface MediaScannerPort {
  scan(input: MediaScanInput): Promise<MediaScanResult>;
}

export const MEDIA_SCANNER = Symbol('MEDIA_SCANNER');

/** Test marker: content whose SHA-256 starts with `deadbeef` is quarantined (EICAR stand-in). */
export const STUB_QUARANTINE_PREFIX = 'deadbeef';

export class StubMediaScanner implements MediaScannerPort {
  async scan(input: MediaScanInput): Promise<MediaScanResult> {
    if (input.sha256.startsWith(STUB_QUARANTINE_PREFIX)) return { status: 'QUARANTINED', reason: 'STUB_SIGNATURE_MATCH' };
    return { status: 'CLEAN' };
  }
}

import type { PublicBatchDto } from '@hunchlabs/contracts';

import { batchPhase, batchStatusLabel, formatCutoff, formatIstDate, formatIstDateTime, preorderDeadline } from '@/lib/public-data';

/**
 * Text for Open Graph cards (Plan 03 G3, §10.3). Public batch data only: no seller contact
 * details, no buyer data. Progress is shown as a floor bucket with an "as of" time, so a cached
 * card never overstates a batch. Cards are cached for at most 10 minutes.
 */
export const OG_SIZE = { width: 1200, height: 630 } as const;
export const OG_BATCH_CACHE_CONTROL = 'public, max-age=600, s-maxage=600';
export const OG_SITE_CACHE_CONTROL = 'public, max-age=86400, s-maxage=86400';

/**
 * Keeps only characters the bundled Latin font can draw (Latin-1, Latin Extended-A, general
 * punctuation). Anything else (₹, other scripts, emoji) is dropped so the renderer never fetches
 * fallback fonts or emoji from a third-party CDN.
 */
export function ogText(value: string, maxLength = 80): string {
  const cleaned = value
    .replace(/[^ -~ -ſ‐-‧‰-⁞]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
}

export interface BatchCardModel {
  brand: string;
  title: string;
  status: string;
  /** e.g. "40%+ of the batch goal"; null while progress is not public. */
  progressLabel: string | null;
  /** 0–100 in steps of 10 (matches the label); null while progress is not public. */
  progressBucketPct: number | null;
  /** Deadline or next date for the current phase. */
  dateLine: string | null;
  asOf: string;
  /** ASCI synthetic-content label when the photo is a render (Plan 03 §10.3). */
  renderLabel: string | null;
  imageUrl: string | null;
}

export function progressBucket(pctBps: number): number {
  return Math.min(100, Math.max(0, Math.floor(pctBps / 1000) * 10));
}

export function batchCardModel(batch: PublicBatchDto, now: Date): BatchCardModel {
  const phase = batchPhase(batch.status);
  let progressLabel: string | null = null;
  let progressBucketPct: number | null = null;
  if (batch.progress) {
    const bucket = progressBucket(batch.progress.pctBps);
    progressBucketPct = bucket;
    if (batch.progress.pctBps >= 10_000) progressLabel = 'Batch goal met';
    else if (bucket >= 10) progressLabel = `${bucket}%+ of the batch goal`;
    else {
      const buyers = batch.progress.buyerCount;
      progressLabel = `${buyers} ${buyers === 1 ? 'buyer' : 'buyers'} so far`;
    }
  }

  let dateLine: string | null = null;
  if (phase === 'open') dateLine = `Pre-orders close ${formatCutoff(preorderDeadline(batch))}`;
  else if (phase === 'upcoming') dateLine = `Pre-orders open ${formatIstDate(batch.opensAt)}`;
  else if (phase === 'goal_met' || phase === 'in_production') dateLine = `Ships by ${formatIstDate(batch.estDispatchBy)}`;

  return {
    brand: ogText(batch.product.brandName, 48),
    title: ogText(batch.product.title, 70),
    status: ogText(batchStatusLabel(batch.status), 48),
    progressLabel,
    progressBucketPct,
    dateLine: dateLine ? ogText(dateLine, 64) : null,
    asOf: `As of ${formatIstDateTime(now)}`,
    renderLabel: batch.product.isRender ? 'Illustrative render. Final product may vary.' : null,
    imageUrl: batch.product.primaryImageUrl,
  };
}

const OG_IMAGE_TYPES = new Set(['image/png', 'image/jpeg']);
const OG_IMAGE_MAX_BYTES = 4 * 1024 * 1024;

/**
 * Loads the product photo as a data URL for the card, or null (the card then renders without
 * it). Only https PNG/JPEG under 4 MB; the renderer cannot draw WebP/AVIF.
 */
export async function loadCardImage(
  url: string | null,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 3_000,
): Promise<string | null> {
  if (!url || !url.startsWith('https://')) return null;
  try {
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
    const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? '';
    if (!response.ok || !OG_IMAGE_TYPES.has(type)) return null;
    const declared = Number(response.headers.get('content-length') ?? '0');
    if (declared > OG_IMAGE_MAX_BYTES) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > OG_IMAGE_MAX_BYTES) return null;
    return `data:${type};base64,${Buffer.from(bytes).toString('base64')}`;
  } catch {
    return null;
  }
}

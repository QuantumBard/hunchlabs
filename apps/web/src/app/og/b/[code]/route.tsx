import { ImageResponse } from 'next/og';

import { isPublicCode, loadBatchPage } from '@/lib/public-data';

import { OG_BATCH_CACHE_CONTROL, OG_SIZE, batchCardModel, loadCardImage } from '../../_lib/card-model';
import { BatchCard } from '../../_lib/cards';

/**
 * Per-batch share card (Plan 03 G3): brand, product, progress bucket, deadline and an "as of"
 * time, from public batch data only. Cached ≤ 10 minutes so progress is never stale for long.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!isPublicCode(code)) return notFound();

  let data: Awaited<ReturnType<typeof loadBatchPage>>;
  try {
    data = await loadBatchPage(code);
  } catch {
    return new Response('Batch card unavailable', { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  if (!data) return notFound();

  const model = batchCardModel(data.batch, new Date());
  const image = await loadCardImage(model.imageUrl);
  return new ImageResponse(<BatchCard model={model} image={image} />, {
    ...OG_SIZE,
    headers: { 'Cache-Control': OG_BATCH_CACHE_CONTROL },
  });
}

function notFound(): Response {
  return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'public, max-age=60' } });
}

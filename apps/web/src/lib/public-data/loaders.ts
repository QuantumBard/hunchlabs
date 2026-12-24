import { hasErrorCode, type RequestOptions } from '@hunchlabs/api-client';
import type {
  PublicBatchCardDto,
  PublicBatchDto,
  PublicBatchListQuery,
  PublicBrandDto,
  PublicProductDto,
  SellerTrackRecordDto,
  ShareCodeResolutionDto,
} from '@hunchlabs/contracts';
import { PUBLIC_REVALIDATE_SECONDS } from '@/lib/api/config';
import { getPublicServerApi } from '@/lib/api/server';

/**
 * Server-side loaders for public pages (Plan 02 §14.4). Anonymous, cache-friendly fetches with ISR
 * (`revalidate` ≤ 600 s) and tags for on-demand revalidation. Exposed for growth's OG images and
 * sitemap: import from `@/lib/public-data`.
 */
export const PUBLIC_DATA_TAGS = {
  batches: 'public:batches',
  batch: (publicCode: string) => `public:batch:${publicCode}`,
  brand: (orgSlug: string) => `public:brand:${orgSlug}`,
  product: (orgSlug: string, productSlug: string) => `public:product:${orgSlug}/${productSlug}`,
} as const;

const PUBLIC_CODE = /^[A-Za-z0-9]{8}$/;
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;

function cached(tags: string[], revalidate = PUBLIC_REVALIDATE_SECONDS): RequestOptions {
  return { fetchInit: { next: { revalidate, tags } } };
}

async function orNull<T>(promise: Promise<T>): Promise<T | null> {
  try {
    return await promise;
  } catch (error) {
    if (hasErrorCode(error, 'NOT_FOUND')) return null;
    throw error;
  }
}

/** Secondary data must never take a page down: any failure becomes `null`. */
async function optional<T>(promise: Promise<T>): Promise<T | null> {
  try {
    return await promise;
  } catch {
    return null;
  }
}

export function isPublicCode(value: string): boolean {
  return PUBLIC_CODE.test(value);
}

export interface BatchPageData {
  resolution: ShareCodeResolutionDto;
  batch: PublicBatchDto;
  /** Product disclosures (LM/FSS particulars, media, past batches). Null if that read failed. */
  product: PublicProductDto | null;
  trackRecord: SellerTrackRecordDto | null;
}

/** `/b/[code]`: share-code resolution + product disclosures + track record. Null → 404. */
export async function loadBatchPage(publicCode: string): Promise<BatchPageData | null> {
  if (!isPublicCode(publicCode)) return null;
  const api = getPublicServerApi();
  const resolution = await orNull(api.storefront.batchByCode(publicCode, cached([PUBLIC_DATA_TAGS.batch(publicCode)])));
  if (!resolution) return null;
  const { batch } = resolution;
  const orgSlug = batch.seller.organisationSlug;
  const [product, trackRecord] = await Promise.all([
    optional(
      api.storefront.product(orgSlug, batch.product.slug, cached([PUBLIC_DATA_TAGS.product(orgSlug, batch.product.slug)])),
    ),
    optional(api.storefront.trackRecord(orgSlug, cached([PUBLIC_DATA_TAGS.brand(orgSlug)]))),
  ]);
  return { resolution, batch, product, trackRecord };
}

export interface BrandPageData {
  brand: PublicBrandDto;
  trackRecord: SellerTrackRecordDto | null;
}

/** `/brands/[orgSlug]`. */
export async function loadBrandPage(orgSlug: string): Promise<BrandPageData | null> {
  if (!SLUG.test(orgSlug)) return null;
  const api = getPublicServerApi();
  const [brand, trackRecord] = await Promise.all([
    orNull(api.storefront.brand(orgSlug, cached([PUBLIC_DATA_TAGS.brand(orgSlug)]))),
    optional(api.storefront.trackRecord(orgSlug, cached([PUBLIC_DATA_TAGS.brand(orgSlug)]))),
  ]);
  return brand ? { brand, trackRecord } : null;
}

export interface ProductPageData {
  product: PublicProductDto;
  trackRecord: SellerTrackRecordDto | null;
}

/** `/brands/[orgSlug]/[productSlug]`. */
export async function loadProductPage(orgSlug: string, productSlug: string): Promise<ProductPageData | null> {
  if (!SLUG.test(orgSlug) || !SLUG.test(productSlug)) return null;
  const api = getPublicServerApi();
  const [product, trackRecord] = await Promise.all([
    orNull(api.storefront.product(orgSlug, productSlug, cached([PUBLIC_DATA_TAGS.product(orgSlug, productSlug)]))),
    optional(api.storefront.trackRecord(orgSlug, cached([PUBLIC_DATA_TAGS.brand(orgSlug)]))),
  ]);
  return product ? { product, trackRecord } : null;
}

/** Discovery list (sitemap, category pages). */
export async function loadPublicBatches(query: Partial<PublicBatchListQuery> = {}): Promise<PublicBatchCardDto[]> {
  const api = getPublicServerApi();
  const page = await api.storefront.batches(query, cached([PUBLIC_DATA_TAGS.batches]));
  return page.items;
}

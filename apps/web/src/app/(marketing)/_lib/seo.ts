import type { MetadataRoute } from 'next';
import { type PublicBatchCardDto, type PublicBatchListQuery, publicBatchListQuerySchema } from '@hunchlabs/contracts';

import { MARKETING_ROUTES } from './site';

/**
 * robots.txt and sitemap.xml builders (Plan 03 G12). Pure, so they are unit-tested without Next.
 * Share links (`/b/…`, `/s/…`) and OG images stay crawlable: link-preview bots need them.
 */
export const ROBOTS_DISALLOW = [
  '/workspace',
  '/account',
  '/auth',
  '/onboarding',
  '/checkout',
  '/orders',
  '/api/',
  '/design-system',
  '/states',
  // Research-era routes, removed by Plan 02 §12.1; never indexed meanwhile.
  '/studies',
  '/participate',
  '/profile',
  '/rewards',
] as const;

/** Only production is indexed. Local, CI, preview and staging deployments disallow everything. */
export function isIndexableEnvironment(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  return env.APP_ENV === 'production';
}

export function buildRobots(options: { indexable: boolean; baseUrl: string }): MetadataRoute.Robots {
  if (!options.indexable) return { rules: [{ userAgent: '*', disallow: '/' }] };
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: [...ROBOTS_DISALLOW] }],
    sitemap: `${options.baseUrl}/sitemap.xml`,
    host: options.baseUrl,
  };
}

/** Listable batch states, taken from the storefront contract (failed batches are never listed). */
export const SITEMAP_BATCH_STATUSES = publicBatchListQuerySchema.shape.status.removeDefault().options;
type ListedStatus = (typeof SITEMAP_BATCH_STATUSES)[number];
const OPEN_STATUSES: ReadonlySet<ListedStatus> = new Set<ListedStatus>(['live', 'upcoming']);

/** The storefront page size cap; enough for the pilot (≤ 100 batches per state). */
export const SITEMAP_BATCH_LIMIT = 100;
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;

export type BatchLister = (query: Partial<PublicBatchListQuery>) => Promise<PublicBatchCardDto[]>;

/** Canonical product page (Plan 02 §12.1); `/b/{code}` redirects here, so it is not listed. */
export function productPath(card: Pick<PublicBatchCardDto, 'sellerSlug' | 'product'>): string {
  return `/brands/${card.sellerSlug}/${card.product.slug}`;
}

export function brandPath(sellerSlug: string): string {
  return `/brands/${sellerSlug}`;
}

/**
 * Marketing pages plus public brand and product pages. Storefront failures never break the
 * sitemap: the affected state is skipped and the next revalidation tries again.
 */
export async function buildSitemap(listBatches: BatchLister | null, baseUrl: string): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = MARKETING_ROUTES.map((route) => ({
    url: `${baseUrl}${route.path === '/' ? '' : route.path}`,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));
  if (!listBatches) return entries;

  const products = new Map<string, ListedStatus>();
  const brands = new Set<string>();
  for (const status of SITEMAP_BATCH_STATUSES) {
    let cards: PublicBatchCardDto[] = [];
    try {
      cards = await listBatches({ status, limit: SITEMAP_BATCH_LIMIT });
    } catch {
      continue;
    }
    for (const card of cards) {
      if (!SLUG.test(card.sellerSlug) || !SLUG.test(card.product.slug)) continue;
      const path = productPath(card);
      if (!products.has(path)) products.set(path, status);
      brands.add(card.sellerSlug);
    }
  }

  for (const [path, status] of products) {
    const open = OPEN_STATUSES.has(status);
    entries.push({ url: `${baseUrl}${path}`, changeFrequency: open ? 'daily' : 'weekly', priority: open ? 0.8 : 0.5 });
  }
  for (const slug of brands) {
    entries.push({ url: `${baseUrl}${brandPath(slug)}`, changeFrequency: 'weekly', priority: 0.6 });
  }
  return entries;
}

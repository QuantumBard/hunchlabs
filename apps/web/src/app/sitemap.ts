import type { MetadataRoute } from 'next';

import { loadPublicBatches } from '@/lib/public-data';

import { buildSitemap } from './(marketing)/_lib/seo';
import { siteUrl } from './(marketing)/_lib/site';

/** Rebuilt hourly; the storefront reads behind it are cached for ≤ 10 minutes. */
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return buildSitemap(loadPublicBatches, siteUrl());
}

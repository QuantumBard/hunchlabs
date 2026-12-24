import type { PublicBatchCardDto, PublicBatchListQuery } from '@hunchlabs/contracts';
import { describe, expect, it, vi } from 'vitest';

import { ROBOTS_DISALLOW, SITEMAP_BATCH_STATUSES, buildRobots, buildSitemap, isIndexableEnvironment } from '@/app/(marketing)/_lib/seo';
import { MARKETING_ROUTES } from '@/app/(marketing)/_lib/site';

const BASE = 'https://hunchlabs.in';

function card(sellerSlug: string, productSlug: string, publicCode = 'Ab3dE6gH'): PublicBatchCardDto {
  return { publicCode, sellerSlug, product: { slug: productSlug } } as unknown as PublicBatchCardDto;
}

describe('robots.txt', () => {
  it('blocks everything outside production', () => {
    expect(isIndexableEnvironment({ APP_ENV: 'production' })).toBe(true);
    for (const APP_ENV of ['staging', 'preview', 'local', 'ci', undefined]) expect(isIndexableEnvironment({ APP_ENV })).toBe(false);
    expect(buildRobots({ indexable: false, baseUrl: BASE })).toEqual({ rules: [{ userAgent: '*', disallow: '/' }] });
  });

  it('in production, hides private areas but keeps share links and OG cards crawlable', () => {
    const robots = buildRobots({ indexable: true, baseUrl: BASE });
    expect(robots.sitemap).toBe(`${BASE}/sitemap.xml`);
    const rule = Array.isArray(robots.rules) ? robots.rules[0] : robots.rules;
    expect(rule?.allow).toBe('/');
    for (const path of ['/workspace', '/account', '/auth', '/checkout', '/orders', '/design-system', '/states']) {
      expect(rule?.disallow).toContain(path);
    }
    const blocked = (url: string) => ROBOTS_DISALLOW.some((prefix) => url.startsWith(prefix));
    for (const url of ['/', '/b/Ab3dE6gH?ch=wa', '/s/Ab3dE6gH-wa-K7Q2M9XR', '/og', '/og/b/Ab3dE6gH', '/brands/millet-co/ragi-chips', '/waitlist', '/pricing']) {
      expect(blocked(url)).toBe(false);
    }
    expect(blocked('/workspace/millet-co')).toBe(true);
    expect(blocked('/api/health')).toBe(true);
  });
});

describe('sitemap.xml', () => {
  it('lists the marketing pages with absolute URLs when no storefront is available', async () => {
    const entries = await buildSitemap(null, BASE);
    expect(entries.map((entry) => entry.url)).toEqual(MARKETING_ROUTES.map((route) => (route.path === '/' ? BASE : `${BASE}${route.path}`)));
    expect(entries.map((entry) => entry.url).join(' ')).not.toMatch(/design-system|states|workspace/);
  });

  it('adds canonical product and brand pages from public batches, deduplicated', async () => {
    const list = vi.fn(async (query: Partial<PublicBatchListQuery>): Promise<PublicBatchCardDto[]> => {
      if (query.status === 'live') return [card('millet-co', 'ragi-chips'), card('millet-co', 'jowar-puffs'), card('Bad Slug', 'x')];
      if (query.status === 'upcoming') return [card('millet-co', 'ragi-chips', 'Zz9yX8wV')];
      if (query.status === 'delivered') return [card('ghee-house', 'a2-ghee')];
      throw new Error('storefront down');
    });
    const entries = await buildSitemap(list, BASE);
    expect(list.mock.calls.map(([query]) => query)).toEqual(SITEMAP_BATCH_STATUSES.map((status) => ({ status, limit: 100 })));
    const urls = entries.map((entry) => entry.url);
    expect(urls.filter((url) => url.includes('/brands/'))).toEqual([
      `${BASE}/brands/millet-co/ragi-chips`,
      `${BASE}/brands/millet-co/jowar-puffs`,
      `${BASE}/brands/ghee-house/a2-ghee`,
      `${BASE}/brands/millet-co`,
      `${BASE}/brands/ghee-house`,
    ]);
    expect(urls.some((url) => url.includes('/b/'))).toBe(false);
    expect(entries.find((entry) => entry.url.endsWith('/ragi-chips'))).toMatchObject({ priority: 0.8, changeFrequency: 'daily' });
    expect(entries.find((entry) => entry.url.endsWith('/a2-ghee'))).toMatchObject({ priority: 0.5 });
  });
});

import type { PublicBatchDto } from '@hunchlabs/contracts';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { OG_BATCH_CACHE_CONTROL, batchCardModel, loadCardImage, ogText, progressBucket } from '@/app/og/_lib/card-model';

const loadBatchPage = vi.fn();
vi.mock('@/lib/public-data', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/public-data')>()),
  loadBatchPage: (code: string) => loadBatchPage(code),
}));

const NOW = new Date('2026-12-24T10:00:00Z');

// Vitest compiles TSX with the classic runtime (Next uses the automatic one): give route modules a React global.
(globalThis as { React?: typeof React }).React = React;

function batch(overrides: Partial<PublicBatchDto> = {}): PublicBatchDto {
  return {
    publicCode: 'Ab3dE6gH',
    status: 'LIVE',
    product: {
      id: '11111111-1111-4111-8111-111111111111',
      slug: 'ragi-chips',
      title: 'Ragi Chips — Masala',
      brandName: 'Millet Co',
      shortDescription: 'Baked ragi chips',
      categorySlug: 'packaged-food',
      primaryImageUrl: null,
      isRender: false,
    },
    seller: {
      organisationSlug: 'millet-co',
      displayName: 'Millet Co',
      legalName: 'Millet Foods Private Limited',
      gstin: '29ABCDE1234F1Z5',
      registeredAddress: '12 MG Road, Bengaluru 560001',
      supportEmail: 'help@milletco.in',
      supportPhoneE164: '+919876543210',
      grievanceOfficerName: 'Asha Rao',
      grievanceEmail: 'grievance@milletco.in',
      verified: true,
      tier: 'NEW',
    },
    targetCapitalMinor: 9_000_000,
    opensAt: '2026-12-20T04:30:00Z',
    cutoffAt: '2027-01-12T18:29:59Z',
    closeAt: null,
    estDispatchFrom: '2027-02-01T00:00:00Z',
    estDispatchBy: '2027-02-15T00:00:00Z',
    progress: null,
    ...overrides,
  } as unknown as PublicBatchDto;
}

describe('OG card text', () => {
  it('drops glyphs the bundled font cannot draw instead of fetching fonts', () => {
    expect(ogText('Ghee ₹499 🧈 रागी — small batch · Pune')).toBe('Ghee 499 — small batch · Pune');
    expect(ogText('a'.repeat(100), 10)).toBe(`${'a'.repeat(9)}…`);
  });

  it('floors progress into 10% buckets', () => {
    expect([0, 999, 1_000, 4_250, 9_999, 10_000, 15_000].map(progressBucket)).toEqual([0, 0, 10, 40, 90, 100, 100]);
  });

  it('shows no numbers while progress is not public', () => {
    const model = batchCardModel(batch(), NOW);
    expect(model).toMatchObject({ brand: 'Millet Co', title: 'Ragi Chips — Masala', progressLabel: null, progressBucketPct: null, status: 'Taking pre-orders' });
    expect(model.dateLine).toBe('Pre-orders close 11:59 pm IST on 12 Jan 2027');
    expect(model.asOf).toBe('As of 24 Dec 2026, 3:30 pm IST');
  });

  it('never overstates progress', () => {
    const progress = { pctBps: 4_250, committedCapitalMinor: 3_825_000, buyerCount: 85, remainingUnits: 115, soldOut: false };
    expect(batchCardModel(batch({ progress }), NOW)).toMatchObject({ progressLabel: '40%+ of the batch goal', progressBucketPct: 40 });
    expect(batchCardModel(batch({ progress: { ...progress, pctBps: 600, buyerCount: 12 } }), NOW).progressLabel).toBe('12 buyers so far');
    expect(batchCardModel(batch({ status: 'FUNDED', progress: { ...progress, pctBps: 10_400 } }), NOW)).toMatchObject({
      progressLabel: 'Batch goal met',
      progressBucketPct: 100,
      dateLine: 'Ships by 15 Feb 2027',
    });
  });

  it('uses an early close as the deadline and labels renders', () => {
    const model = batchCardModel(batch({ closeAt: '2027-01-05T18:29:59Z', product: { ...batch().product, isRender: true } }), NOW);
    expect(model.dateLine).toBe('Pre-orders close 11:59 pm IST on 5 Jan 2027');
    expect(model.renderLabel).toBe('Illustrative render. Final product may vary.');
  });

  it('carries public batch data only (no seller contact or tax details)', () => {
    const text = JSON.stringify(batchCardModel(batch(), NOW));
    for (const secret of ['29ABCDE1234F1Z5', 'help@milletco.in', '+919876543210', 'MG Road', 'Asha Rao', 'Private Limited']) {
      expect(text).not.toContain(secret);
    }
    expect(text).not.toMatch(/escrow|guarantee|assured|funded|capital/i);
  });
});

describe('OG product photo', () => {
  const png = new Uint8Array(new ArrayBuffer(4));
  png.set([0x89, 0x50, 0x4e, 0x47]);
  const respond = (type: string, body: Uint8Array<ArrayBuffer> = png, init: ResponseInit = {}) =>
    vi.fn(async () => new Response(body, { status: 200, headers: { 'content-type': type }, ...init }));

  it('embeds https PNG/JPEG images as data URLs and skips everything else', async () => {
    expect(await loadCardImage('https://cdn.hunchlabs.in/p.png', respond('image/png') as unknown as typeof fetch)).toBe(`data:image/png;base64,${Buffer.from(png).toString('base64')}`);
    expect(await loadCardImage('https://cdn.hunchlabs.in/p.webp', respond('image/webp') as unknown as typeof fetch)).toBeNull();
    expect(await loadCardImage('http://cdn.hunchlabs.in/p.png', respond('image/png') as unknown as typeof fetch)).toBeNull();
    expect(await loadCardImage(null)).toBeNull();
    const failing = vi.fn(async () => {
      throw new Error('offline');
    });
    expect(await loadCardImage('https://cdn.hunchlabs.in/p.png', failing as unknown as typeof fetch)).toBeNull();
    const huge = respond('image/jpeg', png, { headers: { 'content-type': 'image/jpeg', 'content-length': String(5 * 1024 * 1024) } });
    expect(await loadCardImage('https://cdn.hunchlabs.in/p.jpg', huge as unknown as typeof fetch)).toBeNull();
  });
});

describe('OG routes', () => {
  // Block body: a function returned from beforeEach would run as a cleanup hook.
  beforeEach(() => {
    loadBatchPage.mockReset();
  });

  it('renders the per-batch card with ≤ 10-minute caching', async () => {
    loadBatchPage.mockResolvedValue({ batch: batch({ progress: { pctBps: 4_250, committedCapitalMinor: 1, buyerCount: 85, remainingUnits: 1, soldOut: false } }) });
    const { GET } = await import('@/app/og/b/[code]/route');
    const response = await GET(new Request('https://hunchlabs.in/og/b/Ab3dE6gH'), { params: Promise.resolve({ code: 'Ab3dE6gH' }) });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('cache-control')).toBe(OG_BATCH_CACHE_CONTROL);
    expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(1_000);
  }, 30_000);

  it('404s for unknown or malformed codes without calling the API for bad input', async () => {
    const { GET } = await import('@/app/og/b/[code]/route');
    loadBatchPage.mockResolvedValue(null);
    expect((await GET(new Request('https://hunchlabs.in/og/b/Zz9yX8wV'), { params: Promise.resolve({ code: 'Zz9yX8wV' }) })).status).toBe(404);
    expect((await GET(new Request('https://hunchlabs.in/og/b/bad'), { params: Promise.resolve({ code: 'bad' }) })).status).toBe(404);
    expect(loadBatchPage).toHaveBeenCalledTimes(1);
    loadBatchPage.mockImplementation(async () => {
      throw new Error('API down');
    });
    const down = await GET(new Request('https://hunchlabs.in/og/b/Zz9yX8wV'), { params: Promise.resolve({ code: 'Zz9yX8wV' }) });
    expect(down.status).toBe(503);
    expect(down.headers.get('cache-control')).toBe('no-store');
  });

  it('renders the default site card', async () => {
    const { GET } = await import('@/app/og/route');
    const response = GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(1_000);
  }, 30_000);
});

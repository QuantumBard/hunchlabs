import { describe, expect, it } from 'vitest';

import { GET } from '@/app/s/[code]/route';
import { SHORT_LINK_CACHE_CONTROL, shortLinkPath, shortLinkTarget } from '@/app/s/_lib/short-link';
import { touchFromRequest } from '@/lib/attribution';

const call = (code: string) => GET(new Request(`https://hunchlabs.in/s/${code}`), { params: Promise.resolve({ code }) });

describe('short links /s/[code] (Plan 03 G3)', () => {
  it('maps codes to the canonical batch link with channel and referral tags', () => {
    expect(shortLinkTarget('Ab3dE6gH')).toBe('/b/Ab3dE6gH');
    expect(shortLinkTarget('Ab3dE6gH-wa')).toBe('/b/Ab3dE6gH?ch=wa');
    expect(shortLinkTarget('Ab3dE6gH-qr-K7Q2M9XR')).toBe('/b/Ab3dE6gH?ch=qr&ref=K7Q2M9XR');
    expect(shortLinkPath('Ab3dE6gH', 'ig', 'K7Q2M9XR')).toBe('/s/Ab3dE6gH-ig-K7Q2M9XR');
    expect(shortLinkTarget(shortLinkPath('Ab3dE6gH', 'em', 'K7Q2M9XR').slice(3))).toBe('/b/Ab3dE6gH?ch=em&ref=K7Q2M9XR');
  });

  it('rejects malformed codes', () => {
    for (const code of ['', 'Ab3dE6g', 'Ab3dE6gH9', 'Ab3dE6gH-xx', 'Ab3dE6gH-wa-K7', 'Ab3dE6gH-wa-K7Q2M9XR-x', '..%2Fetc', 'Ab3dE6gH-WA']) {
      expect(shortLinkTarget(code)).toBeNull();
    }
  });

  it('302s with a relative Location, ≤ 10-minute public caching and no cookies', async () => {
    const response = await call('Ab3dE6gH-wa-K7Q2M9XR');
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/b/Ab3dE6gH?ch=wa&ref=K7Q2M9XR');
    expect(response.headers.get('cache-control')).toBe(SHORT_LINK_CACHE_CONTROL);
    const maxAges = [...SHORT_LINK_CACHE_CONTROL.matchAll(/max-age=(\d+)/g)].map((match) => Number(match[1]));
    expect(Math.max(...maxAges)).toBeLessThanOrEqual(600);
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('returns 404 for bad codes, also without cookies', async () => {
    const response = await call('nope');
    expect(response.status).toBe(404);
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('lands on a URL the attribution capture recognises as a buyer share', () => {
    const target = shortLinkTarget('Ab3dE6gH-wa-K7Q2M9XR')!;
    expect(touchFromRequest({ url: new URL(target, 'https://hunchlabs.in') }, true)).toMatchObject({
      t: 'buyer_share',
      ch: 'whatsapp',
      sc: 'Ab3dE6gH',
      r: 'K7Q2M9XR',
    });
  });
});

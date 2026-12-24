/**
 * Short share links (Plan 03 G3): `/s/{publicCode}[-{channel}[-{ref}]]`, e.g. `/s/Ab3dE6gH-wa-K7Q2M9XR`
 * → 302 `/b/Ab3dE6gH?ch=wa&ref=K7Q2M9XR`. The redirect is the same for everyone, so it is
 * cacheable and sets no cookies; attribution is captured on the landing page.
 */
const SHORT_CODE = /^([A-Za-z0-9]{8})(?:-(wa|ig|qr|em|li|other)(?:-([A-Za-z0-9]{4,32}))?)?$/;

export const SHORT_LINK_CACHE_CONTROL = 'public, max-age=600, s-maxage=600';

/** Root-relative redirect target, or null when the code is malformed. */
export function shortLinkTarget(code: string): string | null {
  const match = SHORT_CODE.exec(code);
  if (!match) return null;
  const [, publicCode, channel, ref] = match;
  const query = new URLSearchParams();
  if (channel) query.set('ch', channel);
  if (ref) query.set('ref', ref);
  const search = query.toString();
  return `/b/${publicCode}${search ? `?${search}` : ''}`;
}

/** Builds the short path for a share button (inverse of {@link shortLinkTarget}). */
export function shortLinkPath(publicCode: string, channel?: string | null, ref?: string | null): string {
  const parts = [publicCode];
  if (channel) {
    parts.push(channel);
    if (ref) parts.push(ref);
  }
  return `/s/${parts.join('-')}`;
}

export function shortLinkResponse(code: string): Response {
  const location = shortLinkTarget(code);
  if (!location) {
    return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'public, max-age=60' } });
  }
  return new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': SHORT_LINK_CACHE_CONTROL } });
}

/**
 * Route-handler helpers. Redirects use a relative `Location` so they stay on the public origin
 * behind proxies (App Hosting), whatever host the server itself sees.
 */
export function seeOther(path: string, status: 302 | 303 | 307 = 303): Response {
  return new Response(null, {
    status,
    headers: { Location: path, 'Cache-Control': 'private, no-store' },
  });
}

function firstHeaderValue(value: string | null): string | null {
  const first = value?.split(',')[0]?.trim();
  return first ? first.toLowerCase() : null;
}

/**
 * True unless the request carries an `Origin` from another host (CSRF check for form posts).
 * Compares hosts against `X-Forwarded-Host`, then `Host`.
 */
export function isSameOriginRequest(headers: Headers): boolean {
  const origin = headers.get('origin');
  if (!origin || origin === 'null') return origin !== 'null';
  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }
  const candidates = [firstHeaderValue(headers.get('x-forwarded-host')), firstHeaderValue(headers.get('host'))];
  return candidates.some((host) => host !== null && host === originHost);
}

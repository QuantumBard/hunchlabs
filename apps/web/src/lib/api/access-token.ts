/**
 * Bearer-token source for the browser API client: the auth module's session
 * (`@/lib/session/use-session`, which refreshes tokens close to expiry), unless a getter has been
 * registered with {@link setAccessTokenGetter} (tests, or a stepped-up token).
 */
export type AccessTokenGetter = () => Promise<string | null | undefined> | string | null | undefined;

let registered: AccessTokenGetter | null = null;

/** Overrides token retrieval (tests, embedded flows). Pass `null` to restore the session getter. */
export function setAccessTokenGetter(getter: AccessTokenGetter | null): void {
  registered = getter;
}

export async function getBrowserAccessToken(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  if (registered) return (await registered()) ?? null;
  try {
    const { getAccessToken } = await import('@/lib/session/use-session');
    return await getAccessToken();
  } catch {
    return null;
  }
}

const DEVICE_COOKIE = 'hl_did';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** `X-Device-Id` from the first-party `hl_did` cookie, when the auth layer has set one. */
export function readDeviceId(): string | undefined {
  if (typeof document === 'undefined') return undefined;
  for (const part of document.cookie.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === DEVICE_COOKIE) {
      const value = decodeURIComponent(rest.join('='));
      return UUID.test(value) ? value : undefined;
    }
  }
  return undefined;
}

import { createApiClient, type HunchLabsApi } from '@hunchlabs/api-client';
import { serverApiBaseUrl } from './config';

/**
 * Anonymous server-side client for public, cacheable reads (ISR pages, OG images, sitemap).
 * Never forwards cookies or tokens, so responses are safe to cache and share.
 */
export function getPublicServerApi(): HunchLabsApi {
  if (typeof window !== 'undefined') {
    throw new Error('getPublicServerApi() is server-only.');
  }
  return createApiClient({ baseUrl: serverApiBaseUrl(), validateResponses: 'off' });
}

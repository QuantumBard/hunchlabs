import { createApiClient, type HunchLabsApi } from '@hunchlabs/api-client';
import { getBrowserAccessToken, readDeviceId } from './access-token';
import { browserApiBaseUrl } from './config';

let client: HunchLabsApi | null = null;

/** Shared browser client (Bearer from the session, `X-Device-Id`, contract-validated requests). */
export function getBrowserApi(): HunchLabsApi {
  if (!client) {
    client = createApiClient({
      baseUrl: browserApiBaseUrl(),
      getAccessToken: getBrowserAccessToken,
      getDeviceId: readDeviceId,
      validateResponses: process.env.NODE_ENV === 'production' ? 'off' : 'warn',
    });
  }
  return client;
}

/** Test hook: replace or reset the shared client. */
export function setBrowserApiForTests(next: HunchLabsApi | null): void {
  client = next;
}

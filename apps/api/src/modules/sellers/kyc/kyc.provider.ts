import type { KycProviderPort } from '@hunchlabs/application';
import type { ApiEnv } from '@hunchlabs/config';

import { MockKycProvider } from './mock-kyc.provider';
import { parseSetuCredentials, SetuKycProvider, UnavailableKycProvider } from './setu-kyc.provider';

/** DI token for the `KycProviderPort` selected by KYC_PROVIDER (default `mock`). */
export const KYC_PROVIDER = Symbol('KYC_PROVIDER');

export function createKycProvider(env: Pick<ApiEnv, 'KYC_PROVIDER' | 'KYC_PROVIDER_API_KEY'>): KycProviderPort {
  switch (env.KYC_PROVIDER) {
    case 'setu':
      return new SetuKycProvider(parseSetuCredentials(env.KYC_PROVIDER_API_KEY));
    case 'cashfree':
      return new UnavailableKycProvider('cashfree');
    case 'mock':
    default:
      return new MockKycProvider();
  }
}

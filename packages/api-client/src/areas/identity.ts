import {
  bootstrapMeSchema,
  buyerProfileSchema,
  consentListSchema,
  consentStateSchema,
  meSchema,
  recordConsentSchema,
  updateBuyerProfileSchema,
  updateMeSchema,
  type BuyerProfileDto,
  type ConsentListDto,
  type ConsentStateDto,
  type MeDto,
} from '@hunchlabs/contracts';
import type { BodyOf, HttpClient, RequestOptions } from '../core/http.js';

/** Identity (Plan 01 §15.3): `/v1/me*`. */
export function identityApi(http: HttpClient) {
  return {
    /** `GET /v1/me`: works before provisioning (`provisioned: false`). */
    me(options?: RequestOptions): Promise<MeDto> {
      return http.call({ method: 'GET', path: '/me', responseSchema: meSchema }, options);
    },
    /** `POST /v1/me/bootstrap`: JIT provisioning with Terms + Privacy + 18+. */
    bootstrap(body: BodyOf<typeof bootstrapMeSchema>, options?: RequestOptions): Promise<MeDto> {
      return http.call(
        { method: 'POST', path: '/me/bootstrap', body, requestSchema: bootstrapMeSchema, responseSchema: meSchema },
        options,
      );
    },
    /** `PATCH /v1/me`. */
    updateMe(body: BodyOf<typeof updateMeSchema>, options?: RequestOptions): Promise<MeDto> {
      return http.call({ method: 'PATCH', path: '/me', body, requestSchema: updateMeSchema }, options);
    },
    /** `GET /v1/me/consents`. */
    consents(options?: RequestOptions): Promise<ConsentListDto> {
      return http.call({ method: 'GET', path: '/me/consents', responseSchema: consentListSchema }, options);
    },
    /** `POST /v1/me/consents`: grant or withdraw one purpose. */
    recordConsent(body: BodyOf<typeof recordConsentSchema>, options?: RequestOptions): Promise<ConsentStateDto> {
      return http.call(
        { method: 'POST', path: '/me/consents', body, requestSchema: recordConsentSchema, responseSchema: consentStateSchema },
        options,
      );
    },
    /** `GET /v1/me/buyer-profile`. */
    buyerProfile(options?: RequestOptions): Promise<BuyerProfileDto> {
      return http.call({ method: 'GET', path: '/me/buyer-profile', responseSchema: buyerProfileSchema }, options);
    },
    /** `PUT /v1/me/buyer-profile`. */
    updateBuyerProfile(body: BodyOf<typeof updateBuyerProfileSchema>, options?: RequestOptions): Promise<BuyerProfileDto> {
      return http.call(
        {
          method: 'PUT',
          path: '/me/buyer-profile',
          body,
          requestSchema: updateBuyerProfileSchema,
          responseSchema: buyerProfileSchema,
        },
        options,
      );
    },
  };
}

export type IdentityApi = ReturnType<typeof identityApi>;

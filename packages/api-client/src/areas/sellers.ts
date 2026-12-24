import {
  acceptAgreementSchema,
  agreementAcceptanceSchema,
  attachKybDocumentSchema,
  cinCheckRequestSchema,
  complianceLicenceSchema,
  createOrganisationSchema,
  createPayoutAccountSchema,
  fssaiCheckRequestSchema,
  gstinCheckRequestSchema,
  kybDocumentSchema,
  kycCheckSchema,
  organisationSchema,
  panCheckRequestSchema,
  payoutAccountSchema,
  sellerAgreementStatusSchema,
  sellerProfileSchema,
  signedAssetUrlSchema,
  sellerVerificationSchema,
  slugAvailabilitySchema,
  submitSellerProfileSchema,
  udyamCheckRequestSchema,
  updateOrganisationSchema,
  updateSellerProfileSchema,
  upsertComplianceLicenceSchema,
  type AgreementAcceptanceDto,
  type ComplianceLicenceDto,
  type KybDocumentDto,
  type KycCheckDto,
  type OrganisationDto,
  type PayoutAccountDto,
  type SellerAgreementCode,
  type SellerAgreementStatusDto,
  type SellerProfileDto,
  type SignedAssetUrlDto,
  type SellerVerificationDto,
  type SlugAvailabilityDto,
} from '@hunchlabs/contracts';
import { type BodyOf, type HttpClient, type RequestOptions, listOf, seg } from '../core/http.js';

export type KycCheckKind = 'pan' | 'gstin' | 'cin' | 'udyam' | 'fssai';

/** Seller organisation & KYB (Plan 02 §11.1). Seller routes send `X-Organisation-Id`. */
export function sellersApi(http: HttpClient) {
  return {
    /** `POST /organisations` (phone verified): org + OWNER membership + `SellerProfile(NOT_STARTED)`. */
    createOrganisation(body: BodyOf<typeof createOrganisationSchema>, options?: RequestOptions): Promise<OrganisationDto> {
      return http.call(
        {
          method: 'POST',
          path: '/organisations',
          body,
          requestSchema: createOrganisationSchema,
          responseSchema: organisationSchema,
        },
        options,
      );
    },
    /** `GET /organisations/slug-availability?slug=`. */
    slugAvailability(slug: string, options?: RequestOptions): Promise<SlugAvailabilityDto> {
      return http.call(
        { method: 'GET', path: '/organisations/slug-availability', query: { slug }, responseSchema: slugAvailabilitySchema },
        options,
      );
    },
    /** `GET /organisations/:organisationId` (`member:read`). */
    organisation(organisationId: string, options?: RequestOptions): Promise<OrganisationDto> {
      return http.call(
        { method: 'GET', path: `/organisations/${seg(organisationId)}`, tenant: true, responseSchema: organisationSchema },
        options,
      );
    },
    /** `PATCH /organisations/:organisationId` (`workspace:manage`). Slug only while unlocked. */
    updateOrganisation(
      organisationId: string,
      body: BodyOf<typeof updateOrganisationSchema>,
      options?: RequestOptions,
    ): Promise<OrganisationDto> {
      return http.call(
        {
          method: 'PATCH',
          path: `/organisations/${seg(organisationId)}`,
          body,
          tenant: true,
          requestSchema: updateOrganisationSchema,
          responseSchema: organisationSchema,
        },
        options,
      );
    },

    /** `GET /seller-profile`. */
    profile(options?: RequestOptions): Promise<SellerProfileDto> {
      return http.call({ method: 'GET', path: '/seller-profile', tenant: true, responseSchema: sellerProfileSchema }, options);
    },
    /** `PATCH /seller-profile`: drafts allowed; material edits on a VERIFIED profile go back to review. */
    updateProfile(body: BodyOf<typeof updateSellerProfileSchema>, options?: RequestOptions): Promise<SellerProfileDto> {
      return http.call(
        {
          method: 'PATCH',
          path: '/seller-profile',
          body,
          tenant: true,
          requestSchema: updateSellerProfileSchema,
          responseSchema: sellerProfileSchema,
        },
        options,
      );
    },
    /** `POST /seller-profile/checks/pan`. */
    checkPan(body: BodyOf<typeof panCheckRequestSchema>, options?: RequestOptions): Promise<KycCheckDto> {
      return http.call(
        { method: 'POST', path: '/seller-profile/checks/pan', body, tenant: true, requestSchema: panCheckRequestSchema, responseSchema: kycCheckSchema },
        options,
      );
    },
    /** `POST /seller-profile/checks/gstin`. */
    checkGstin(body: BodyOf<typeof gstinCheckRequestSchema>, options?: RequestOptions): Promise<KycCheckDto> {
      return http.call(
        { method: 'POST', path: '/seller-profile/checks/gstin', body, tenant: true, requestSchema: gstinCheckRequestSchema, responseSchema: kycCheckSchema },
        options,
      );
    },
    /** `POST /seller-profile/checks/cin` (CIN or LLPIN). */
    checkCin(body: BodyOf<typeof cinCheckRequestSchema>, options?: RequestOptions): Promise<KycCheckDto> {
      return http.call(
        { method: 'POST', path: '/seller-profile/checks/cin', body, tenant: true, requestSchema: cinCheckRequestSchema, responseSchema: kycCheckSchema },
        options,
      );
    },
    /** `POST /seller-profile/checks/udyam`. */
    checkUdyam(body: BodyOf<typeof udyamCheckRequestSchema>, options?: RequestOptions): Promise<KycCheckDto> {
      return http.call(
        { method: 'POST', path: '/seller-profile/checks/udyam', body, tenant: true, requestSchema: udyamCheckRequestSchema, responseSchema: kycCheckSchema },
        options,
      );
    },
    /** `POST /seller-profile/checks/fssai`. */
    checkFssai(body: BodyOf<typeof fssaiCheckRequestSchema>, options?: RequestOptions): Promise<KycCheckDto> {
      return http.call(
        { method: 'POST', path: '/seller-profile/checks/fssai', body, tenant: true, requestSchema: fssaiCheckRequestSchema, responseSchema: kycCheckSchema },
        options,
      );
    },
    /** `POST /seller-profile/documents`: attach an uploaded `KYB_DOC` asset. */
    attachDocument(body: BodyOf<typeof attachKybDocumentSchema>, options?: RequestOptions): Promise<KybDocumentDto> {
      return http.call(
        {
          method: 'POST',
          path: '/seller-profile/documents',
          body,
          tenant: true,
          requestSchema: attachKybDocumentSchema,
          responseSchema: kybDocumentSchema,
        },
        options,
      );
    },
    /** `GET /seller-profile/documents`. */
    documents(options?: RequestOptions): Promise<KybDocumentDto[]> {
      return http.call(
        { method: 'GET', path: '/seller-profile/documents', tenant: true, responseSchema: listOf(kybDocumentSchema) },
        options,
      );
    },
    /** `GET /seller-profile/documents/:id/url` (`seller_profile:manage`, audited): short-lived signed URL. */
    documentUrl(documentId: string, options?: RequestOptions): Promise<SignedAssetUrlDto> {
      return http.call(
        { method: 'GET', path: `/seller-profile/documents/${seg(documentId)}/url`, tenant: true, responseSchema: signedAssetUrlSchema },
        options,
      );
    },
    /** `GET /seller-profile/checks`: redacted KYC check history, newest first. */
    checks(options?: RequestOptions): Promise<KycCheckDto[]> {
      return http.call({ method: 'GET', path: '/seller-profile/checks', tenant: true, responseSchema: listOf(kycCheckSchema) }, options);
    },
    /** `GET /seller-profile/licences`: category licences (§3.1 step 4). */
    licences(options?: RequestOptions): Promise<ComplianceLicenceDto[]> {
      return http.call(
        { method: 'GET', path: '/seller-profile/licences', tenant: true, responseSchema: listOf(complianceLicenceSchema) },
        options,
      );
    },
    /** `POST /seller-profile/licences`: create or update by licence type. */
    upsertLicence(body: BodyOf<typeof upsertComplianceLicenceSchema>, options?: RequestOptions): Promise<ComplianceLicenceDto> {
      return http.call(
        {
          method: 'POST',
          path: '/seller-profile/licences',
          body,
          tenant: true,
          requestSchema: upsertComplianceLicenceSchema,
          responseSchema: complianceLicenceSchema,
        },
        options,
      );
    },
    /** `POST /seller-profile/submit` (OWNER): opens `ModerationCase(SELLER_KYB)`. */
    submitProfile(body: BodyOf<typeof submitSellerProfileSchema>, options?: RequestOptions): Promise<SellerVerificationDto> {
      return http.call(
        {
          method: 'POST',
          path: '/seller-profile/submit',
          body,
          tenant: true,
          requestSchema: submitSellerProfileSchema,
          responseSchema: sellerVerificationSchema,
        },
        options,
      );
    },
    /** `GET /seller-profile/verification`: checklist, seller-visible notes, capabilities (§3.5–3.6). */
    verification(options?: RequestOptions): Promise<SellerVerificationDto> {
      return http.call(
        { method: 'GET', path: '/seller-profile/verification', tenant: true, responseSchema: sellerVerificationSchema },
        options,
      );
    },

    /** `POST /payout-accounts` 🔑⬆ (OWNER): penny-drop + name match, then the PA linked account. */
    createPayoutAccount(body: BodyOf<typeof createPayoutAccountSchema>, options?: RequestOptions): Promise<PayoutAccountDto> {
      return http.call(
        {
          method: 'POST',
          path: '/payout-accounts',
          body,
          tenant: true,
          idempotent: true,
          requestSchema: createPayoutAccountSchema,
          responseSchema: payoutAccountSchema,
        },
        options,
      );
    },
    /** `GET /payout-accounts`: masked view. */
    payoutAccounts(options?: RequestOptions): Promise<PayoutAccountDto[]> {
      return http.call({ method: 'GET', path: '/payout-accounts', tenant: true, responseSchema: listOf(payoutAccountSchema) }, options);
    },

    /** `POST /agreements/:code/accept` (OWNER/ADMIN). */
    acceptAgreement(
      code: SellerAgreementCode,
      body: BodyOf<typeof acceptAgreementSchema>,
      options?: RequestOptions,
    ): Promise<AgreementAcceptanceDto> {
      return http.call(
        {
          method: 'POST',
          path: `/agreements/${seg(code)}/accept`,
          body,
          tenant: true,
          requestSchema: acceptAgreementSchema,
          responseSchema: agreementAcceptanceSchema,
        },
        options,
      );
    },
    /** `GET /agreements`: each agreement's current version and this organisation's acceptance of it. */
    agreements(options?: RequestOptions): Promise<SellerAgreementStatusDto[]> {
      return http.call(
        { method: 'GET', path: '/agreements', tenant: true, responseSchema: listOf(sellerAgreementStatusSchema) },
        options,
      );
    },
  };
}

export type SellersApi = ReturnType<typeof sellersApi>;

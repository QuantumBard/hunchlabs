import * as contracts from '@hunchlabs/contracts';
import { $Enums } from '@hunchlabs/database';
import * as domain from '@hunchlabs/domain';
import { describe, expect, it } from 'vitest';
import type { ZodEnum } from 'zod';

const values = (schema: ZodEnum<[string, ...string[]]>) => [...schema.options].sort();
const prisma = (name: keyof typeof $Enums) => Object.values($Enums[name] as Record<string, string>).sort();

/** Contracts (API surface) ↔ Prisma (storage) ↔ domain (state machines) must agree. */
describe('enum consistency', () => {
  const pairs: Array<[keyof typeof $Enums, ZodEnum<[string, ...string[]]>]> = [
    ['UserStatus', contracts.userStatusSchema],
    ['UserIntent', contracts.userIntentSchema],
    ['OrganisationRole', contracts.organisationRoleSchema],
    ['PlatformRole', contracts.platformRoleSchema],
    ['MembershipStatus', contracts.membershipStatusSchema],
    ['DataRequestType', contracts.dataRequestTypeSchema],
    ['DataRequestStatus', contracts.dataRequestStatusSchema],
    ['WaitlistRole', contracts.waitlistRoleSchema],
    ['WaitlistStatus', contracts.waitlistStatusSchema],
    ['OrganisationStatus', contracts.organisationStatusSchema],
    ['LegalEntityType', contracts.legalEntityTypeSchema],
    ['SellerVerificationStatus', contracts.sellerVerificationStatusSchema],
    ['GstRegistrationMode', contracts.gstRegistrationModeSchema],
    ['SellerTier', contracts.sellerTierSchema],
    ['PayoutAccountStatus', contracts.payoutAccountStatusSchema],
    ['LinkedAccountStatus', contracts.linkedAccountStatusSchema],
    ['KycCheckType', contracts.kycCheckTypeSchema],
    ['KycCheckStatus', contracts.kycCheckStatusSchema],
    ['ProductStatus', contracts.productStatusSchema],
    ['BatchStatus', contracts.batchStatusSchema],
    ['BatchPaymentMode', contracts.batchPaymentModeSchema],
    ['TermsVersionStatus', contracts.termsVersionStatusSchema],
    ['PreorderStatus', contracts.preorderStatusSchema],
    ['PaymentStatus', contracts.paymentStatusSchema],
    ['RefundStatus', contracts.refundStatusSchema],
    ['RefundReason', contracts.refundReasonSchema],
    ['PayoutStatus', contracts.payoutStatusSchema],
    ['PayoutType', contracts.payoutTypeSchema],
    ['ShipmentStatus', contracts.shipmentStatusSchema],
    ['ManifestStatus', contracts.manifestStatusSchema],
    ['GrievanceStatus', contracts.grievanceStatusSchema],
    ['ChargebackStatus', contracts.chargebackStatusSchema],
  ];

  it.each(pairs)('Prisma %s matches its contract schema', (name, schema) => {
    expect(values(schema)).toEqual(prisma(name));
  });

  it.each([
    ['SellerVerificationStatus', domain.SELLER_VERIFICATION_STATUSES],
    ['ProductStatus', domain.PRODUCT_STATUSES],
    ['BatchStatus', domain.BATCH_STATUSES],
    ['PreorderStatus', domain.PREORDER_STATUSES],
    ['PaymentStatus', domain.PAYMENT_STATUSES],
    ['RefundStatus', domain.REFUND_STATUSES],
    ['PayoutStatus', domain.PAYOUT_STATUSES],
    ['ShipmentStatus', domain.SHIPMENT_STATUSES],
    ['GrievanceStatus', domain.GRIEVANCE_STATUSES],
    ['ManifestStatus', domain.MANIFEST_STATUSES],
    ['TermsVersionStatus', domain.TERMS_VERSION_STATUSES],
    ['ChargebackStatus', domain.CHARGEBACK_STATUSES],
  ] as const)('domain state machine %s matches Prisma', (name, statuses) => {
    expect([...statuses].sort()).toEqual(prisma(name));
  });
});

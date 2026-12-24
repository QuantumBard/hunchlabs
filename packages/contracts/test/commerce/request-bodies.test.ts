import { describe, expect, it } from 'vitest';
import type { ZodTypeAny } from 'zod';
import {
  acceptAgreementSchema,
  acceptChargebackSchema,
  acknowledgeGrievanceSchema,
  amendmentResponseSchema,
  approvePayoutSchema,
  bulkShipmentsSchema,
  cancelBatchSchema,
  cancelPreorderSchema,
  chargebackEvidenceSchema,
  createAddressSchema,
  createAdvanceRequestSchema,
  createGrievanceSchema,
  createOrganisationSchema,
  createPayoutAccountSchema,
  createPreorderCheckoutSchema,
  createProductMediaSchema,
  createProductSchema,
  createProductVariantSchema,
  createUploadIntentSchema,
  foodPackagedComplianceSchema,
  manualApproveRefundSchema,
  manualCompleteRefundSchema,
  moderationDecisionSchema,
  registerInterestSchema,
  rejectPayoutSchema,
  resolveReconciliationDiscrepancySchema,
  submitBatchSchema,
  updateSellerProfileSchema,
  updateShipmentSchema,
  verifyPayoutPoSchema,
  voidPreorderSchema,
} from '../../src/commerce.js';
import { ID } from './fixtures.js';

/** A valid body for each request schema; each must parse, and fail once an unknown key is added. */
const validBodies: Array<[string, ZodTypeAny, Record<string, unknown>]> = [
  [
    'createOrganisation',
    createOrganisationSchema,
    {
      displayName: 'Millet Co',
      slug: 'millet-co',
      legalEntityType: 'LLP',
      primaryCategoryId: ID.a,
      stateCode: 'KA',
      onboardingProfile: { audienceSizeBucket: '2k-10k', mainChannels: ['instagram'], plannedBatchMonth: '2027-02' },
      attribution: { utmSource: 'instagram', channel: 'instagram' },
    },
  ],
  ['updateSellerProfile', updateSellerProfileSchema, { legalName: 'Millet Co LLP', pan: 'AAPFU0939F', gstMode: 'REGULAR', gstin: '27AAPFU0939F1ZV' }],
  ['createPayoutAccount', createPayoutAccountSchema, { accountHolderName: 'Millet Co LLP', accountNumber: '50100123456789', ifsc: 'HDFC0001234' }],
  ['acceptAgreement', acceptAgreementSchema, { documentVersion: '2027-01', accepted: true }],
  [
    'createProduct',
    createProductSchema,
    {
      categoryId: ID.a,
      title: 'Ragi chips',
      slug: 'ragi-chips',
      brandName: 'Millet Co',
      shortDescription: 'Crunchy millet chips, baked',
      hsnCode: '1905',
      gstRateBps: 1_200,
    },
  ],
  [
    'createProductVariant',
    createProductVariantSchema,
    {
      sku: 'RAGI-60G',
      name: '60 g pouch',
      netQuantityValue: 60,
      netQuantityUnit: 'g',
      mrpMinor: 5_000,
      shippingWeightGrams: 80,
      lengthMm: 200,
      widthMm: 150,
      heightMm: 40,
    },
  ],
  ['createUploadIntent', createUploadIntentSchema, { purpose: 'PRODUCT_MEDIA', mimeType: 'image/jpeg', sizeBytes: 1_000_000, sha256: 'a'.repeat(64) }],
  ['createProductMedia', createProductMediaSchema, { assetId: ID.a, role: 'PRIMARY', altText: 'Pouch front' }],
  ['submitBatch', submitBatchSchema, { acknowledgeNetProceeds: true }],
  ['cancelBatch', cancelBatchSchema, { reason: 'Supplier went out of business', confirm: true }],
  [
    'createPreorderCheckout',
    createPreorderCheckoutSchema,
    {
      batchId: ID.a,
      termsVersionId: ID.b,
      items: [{ tierId: ID.c, quantity: 2 }],
      addressId: ID.d,
      confirmTotalMinor: 98_000,
      attribution: { shareCode: 'Ab3dE7gH', channel: 'whatsapp' },
      publicDisplayConsent: true,
    },
  ],
  [
    'createAddress',
    createAddressSchema,
    { name: 'Asha Rao', phoneE164: '+919876543210', line1: '12 MG Road', city: 'Bengaluru', stateCode: 'KA', pincode: '560001' },
  ],
  ['cancelPreorder', cancelPreorderSchema, { reason: 'CHANGED_MIND' }],
  ['amendmentResponse', amendmentResponseSchema, { amendmentId: ID.a, outcome: 'REFUND' }],
  [
    'bulkShipments',
    bulkShipmentsSchema,
    { rows: [{ preorderNumber: 'HL-PO-27-000123', carrier: 'Delhivery', awb: 'AWB123456', handedOverAt: '2027-03-21T10:00:00+05:30' }] },
  ],
  ['updateShipment', updateShipmentSchema, { status: 'IN_TRANSIT' }],
  [
    'createAdvanceRequest',
    createAdvanceRequestSchema,
    {
      supplierName: 'Packaging Pvt Ltd',
      supplierGstin: '29ABCDE1234F1ZW',
      poAmountMinor: 4_000_000,
      requestedAmountMinor: 3_000_000,
      poAssetIds: [ID.a],
      expectedSupplyDate: '2027-03-10T10:00:00+05:30',
    },
  ],
  ['approvePayout', approvePayoutSchema, { confirmNetMinor: 9_000_000 }],
  ['verifyPayoutPo', verifyPayoutPoSchema, { note: 'PO matches the supplier invoice.' }],
  ['rejectPayout', rejectPayoutSchema, { reason: 'The PO total does not match the advance requested.' }],
  ['manualApproveRefund', manualApproveRefundSchema, { note: 'UTR checked against the bank statement.' }],
  ['resolveReconciliationDiscrepancy', resolveReconciliationDiscrepancySchema, { status: 'RESOLVED', note: 'Settlement arrived a day late.' }],
  ['acknowledgeGrievance', acknowledgeGrievanceSchema, { body: 'We are looking into the torn pouches.' }],
  ['chargebackEvidence', chargebackEvidenceSchema, { evidenceAssetIds: [ID.a] }],
  ['acceptChargeback', acceptChargebackSchema, { note: 'The courier lost the parcel.' }],
  [
    'manualCompleteRefund',
    manualCompleteRefundSchema,
    {
      destination: { method: 'UPI', vpa: 'asha@okhdfc' },
      amountMinor: 49_000,
      bankReference: 'UTR1234567',
      paidAt: '2027-03-01T10:00:00Z',
      reason: 'Provider refunds failed three times; paid by UPI transfer.',
    },
  ],
  ['createGrievance', createGrievanceSchema, { category: 'DAMAGED', preorderId: ID.a, subject: 'Pouch torn', description: 'Two of the ten pouches arrived torn open.' }],
  ['moderationDecision', moderationDecisionSchema, { decision: 'REQUEST_CHANGES', sellerVisibleNotes: 'Add a back label image' }],
  ['voidPreorder', voidPreorderSchema, { reason: 'Seller member purchase detected' }],
  ['registerInterest', registerInterestSchema, { channel: 'EMAIL', email: 'asha@example.com', notifyConsent: true }],
  [
    'foodPackagedCompliance',
    foodPackagedComplianceSchema,
    {
      manufacturerName: 'Millet Co LLP',
      manufacturerAddress: '12 Industrial Area, Bengaluru',
      consumerCareEmail: 'care@milletco.in',
      consumerCarePhoneE164: '+919876543210',
      countryOfOrigin: 'IN',
      fssaiLicenceNumber: '10020042007183',
      ingredients: ['Ragi flour', 'Rice bran oil', 'Salt'],
      allergens: [],
      vegMark: 'VEG',
      nutrition: {
        basis: 'PER_100G',
        energyKcal: 480,
        proteinG: 8,
        carbohydrateG: 62,
        totalSugarsG: 2,
        addedSugarsG: 0,
        totalFatG: 22,
        saturatedFatG: 4,
        transFatG: 0,
        sodiumMg: 600,
      },
      storageInstructions: 'Store in a cool, dry place',
      bestBeforeText: 'Best before 6 months from manufacture',
      shelfLifeDays: 180,
      returnPolicyCode: 'FOOD_DAMAGE_ONLY_48H',
    },
  ],
];

describe('commerce request bodies', () => {
  it.each(validBodies)('%s accepts a valid body', (_name, schema, body) => {
    const result = schema.safeParse(body);
    expect(result.error?.issues ?? []).toEqual([]);
  });

  it.each(validBodies)('%s rejects unknown keys', (_name, schema, body) => {
    expect(schema.safeParse({ ...body, unexpectedField: true }).success).toBe(false);
  });
});

describe('specific body rules', () => {
  it('rejects negative money', () => {
    expect(createProductVariantSchema.safeParse({ ...validBodies[5]![2], mrpMinor: -1 }).success).toBe(false);
    expect(
      createPreorderCheckoutSchema.safeParse({ ...validBodies[10]![2], confirmTotalMinor: -98_000 }).success,
    ).toBe(false);
  });

  it('rejects duplicate tiers in checkout and zero quantity', () => {
    const body = validBodies[10]![2];
    expect(
      createPreorderCheckoutSchema.safeParse({
        ...body,
        items: [
          { tierId: ID.c, quantity: 1 },
          { tierId: ID.c, quantity: 1 },
        ],
      }).success,
    ).toBe(false);
    expect(createPreorderCheckoutSchema.safeParse({ ...body, items: [{ tierId: ID.c, quantity: 0 }] }).success).toBe(
      false,
    );
  });

  it('rejects unknown keys inside nested attribution', () => {
    expect(
      createPreorderCheckoutSchema.safeParse({ ...validBodies[10]![2], attribution: { channel: 'qr', email: 'x@y.z' } })
        .success,
    ).toBe(false);
  });

  it('rejects reserved organisation slugs', () => {
    expect(createOrganisationSchema.safeParse({ ...validBodies[0]![2], slug: 'admin' }).success).toBe(false);
  });

  it('enforces upload size limits per type', () => {
    const base = validBodies[6]![2];
    expect(createUploadIntentSchema.safeParse({ ...base, sizeBytes: 11 * 1024 * 1024 }).success).toBe(false);
    expect(
      createUploadIntentSchema.safeParse({ ...base, mimeType: 'video/mp4', sizeBytes: 49 * 1024 * 1024 }).success,
    ).toBe(true);
    expect(
      createUploadIntentSchema.safeParse({ ...base, purpose: 'KYB_DOC', mimeType: 'application/pdf', sizeBytes: 16 * 1024 * 1024 })
        .success,
    ).toBe(false);
    expect(createUploadIntentSchema.safeParse({ ...base, mimeType: 'image/gif' }).success).toBe(false);
  });

  it('requires a reason for non-approve moderation decisions', () => {
    expect(moderationDecisionSchema.safeParse({ decision: 'REJECT' }).success).toBe(false);
    expect(moderationDecisionSchema.safeParse({ decision: 'APPROVE' }).success).toBe(true);
    expect(moderationDecisionSchema.safeParse({ decision: 'APPROVE', founderVisibleNotes: 'x' }).success).toBe(false);
  });

  it('rejects a food listing with shelf life under 90 days or wrong return policy', () => {
    const food = validBodies[validBodies.length - 1]![2];
    expect(foodPackagedComplianceSchema.safeParse({ ...food, shelfLifeDays: 60 }).success).toBe(false);
    expect(foodPackagedComplianceSchema.safeParse({ ...food, returnPolicyCode: 'APPAREL_DEFECT_7D' }).success).toBe(
      false,
    );
  });

  it('rejects a GSTIN for an unregistered-enrolled seller', () => {
    expect(
      updateSellerProfileSchema.safeParse({ gstMode: 'UNREGISTERED_ENROLLED', gstin: '27AAPFU0939F1ZV' }).success,
    ).toBe(false);
  });
});

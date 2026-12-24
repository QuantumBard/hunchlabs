import type { PublicBatchDto, ServiceabilityDto } from '@hunchlabs/contracts';

export const TIER_SINGLE = '5b0d7c1e-1f3a-4c55-9a51-0d3f6a1b2c01';
export const TIER_TEN = '5b0d7c1e-1f3a-4c55-9a51-0d3f6a1b2c02';
export const ADDRESS_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

/** ₹1,50,000 goal, closes 11:59 pm IST on 15 Jan 2027, 30/60/10 release, ₹10,000 pre-order cap. */
export const BATCH: PublicBatchDto = {
  id: '0f8fad5b-d9cb-469f-a165-70867728950e',
  publicCode: 'Ab12Cd34',
  number: 3,
  status: 'LIVE',
  product: {
    id: '1e2d3c4b-5a69-4788-9a1b-2c3d4e5f6a7b',
    slug: 'ragi-chips',
    title: 'Ragi Chips',
    brandName: 'Millet Co',
    shortDescription: 'Crunchy ragi chips, baked in small batches.',
    categorySlug: 'snacks',
    primaryImageUrl: null,
    isRender: false,
  },
  seller: {
    organisationSlug: 'millet-co',
    displayName: 'Millet Co',
    legalName: 'Millet Co Foods LLP',
    gstin: '29ABCDE1234F1Z5',
    registeredAddress: '12 MG Road, Bengaluru, Karnataka 560001',
    supportEmail: 'care@milletco.example',
    supportPhoneE164: '+919876543210',
    grievanceOfficerName: 'Asha Rao',
    grievanceEmail: 'grievance@milletco.example',
    grievanceOfficerDesignation: 'Grievance Officer',
    grievancePhoneE164: '+919876543211',
    fssaiLicenceNumber: '11224333000123',
    verified: true,
    tier: 'NEW',
  },
  termsVersionId: '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
  termsLabel: 'Batch #3 terms v1',
  termsChecksumSha256: 'a'.repeat(64),
  targetCapitalMinor: 15_000_000,
  opensAt: '2027-01-01T18:30:00.000Z',
  cutoffAt: '2027-01-15T18:29:59.000Z',
  closeAt: null,
  estDispatchFrom: '2027-01-24T18:30:00.000Z',
  estDispatchBy: '2027-02-05T18:29:59.000Z',
  dispatchDeadlineAt: '2027-02-12T18:29:59.000Z',
  refundPolicyCode: 'PLATFORM_STANDARD_V1',
  returnPolicyCode: 'FOOD_DAMAGE_ONLY_48H',
  releasePolicy: {
    advanceBps: 3000,
    dispatchBps: 6000,
    holdbackBps: 1000,
    advanceRequiresPo: true,
    buyerProtectionCapMinor: 500_000,
    maxPreorderTotalMinor: 1_000_000,
  },
  tiers: [
    {
      id: TIER_SINGLE,
      code: 'SINGLE',
      label: 'Single pack',
      variantName: '60 g',
      unitsPerItem: 1,
      priceMinor: 4900,
      mrpMinor: 5500,
      maxQtyPerBuyer: 10,
      maxItems: null,
      soldOut: false,
      unitSalePriceLabel: '₹81.67 per 100 g',
    },
    {
      id: TIER_TEN,
      code: 'TEN',
      label: 'Pack of 10',
      variantName: '60 g',
      unitsPerItem: 10,
      priceMinor: 44_100,
      mrpMinor: 55_000,
      maxQtyPerBuyer: 3,
      maxItems: 2,
      soldOut: false,
      unitSalePriceLabel: null,
    },
  ],
  zones: [
    { code: 'KA', label: 'Karnataka', deliveryFeeMinor: 0, coverageSummary: 'Karnataka' },
    { code: 'SOUTH', label: 'South India', deliveryFeeMinor: 6000, coverageSummary: 'Tamil Nadu, Kerala' },
  ],
  minPriceMinor: 4900,
  progress: null,
  updates: [],
};

export function serviceable(pincode: string, deliveryFeeMinor = 6000): ServiceabilityDto {
  return {
    pincode,
    serviceable: true,
    zoneCode: 'SOUTH',
    zoneLabel: 'South India',
    deliveryFeeMinor,
    estDeliveryFrom: '2027-01-27T18:30:00.000Z',
    estDeliveryBy: '2027-02-09T18:29:59.000Z',
    reason: null,
  };
}

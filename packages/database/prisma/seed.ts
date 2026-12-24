/**
 * Demo seed for local development (never run against production).
 *
 * Creates a coherent all-or-nothing pre-order world using the Plan 02 worked-example money
 * values: the category tree (§4.1), one VERIFIED ESTABLISHED seller (Kora Foods Lab, Karnataka),
 * one APPROVED product ("Baked Millet Chips", 60 g pouch), one LIVE batch (target ₹2,45,000,
 * tiers ₹49 / ₹490 / ₹940 / ₹2,250, zones KA ₹0 · MH ₹40 · rest of India ₹60, release 50/40/10)
 * and two buyers with confirmed, captured pre-orders and balanced ledger journals.
 *
 * Units: the plan's example (500 × 10-pack = ₹2,45,000) means 5,000 base pouches, so MOQ is
 * 5,000 pouches and maxUnits 7,500 (≤ 3 × MOQ) — the plan's "500 / 750" would not fit its own
 * target. All ids are fixed (see SEED_IDS) so dev tokens can be minted for the seeded users:
 *   pnpm --filter @hunchlabs/api dev:token -- --user buyer1
 *
 * Idempotent: rows are upserted by fixed id; immutable rows (published terms, ledger,
 * consents, agreements, KYC evidence) are created only when absent.
 */
import { createHash } from 'node:crypto';

import { Prisma, PrismaClient } from '@prisma/client';
import { canonicalJson } from '@hunchlabs/domain';
import { DEFAULT_LEGAL_DOCUMENT_VERSIONS } from '@hunchlabs/config';

const prisma = new PrismaClient();

export const SEED_IDS = {
  users: {
    staff: '00000000-0000-4000-8000-000000000001',
    sellerOwner: '00000000-0000-4000-8000-000000000002',
    buyer1: '00000000-0000-4000-8000-000000000003',
    buyer2: '00000000-0000-4000-8000-000000000004',
  },
  organisation: '10000000-0000-4000-8000-000000000001',
  sellerProfile: '10000000-0000-4000-8000-000000000002',
  registeredAddress: '10000000-0000-4000-8000-000000000003',
  pickupAddress: '10000000-0000-4000-8000-000000000004',
  payoutAccount: '10000000-0000-4000-8000-000000000005',
  linkedAccount: '10000000-0000-4000-8000-000000000006',
  fssaiLicence: '10000000-0000-4000-8000-000000000007',
  membership: '10000000-0000-4000-8000-000000000008',
  priceBook: '20000000-0000-4000-8000-000000000001',
  product: '30000000-0000-4000-8000-000000000001',
  variant: '30000000-0000-4000-8000-000000000002',
  batch: '40000000-0000-4000-8000-000000000001',
  termsVersion: '40000000-0000-4000-8000-000000000002',
  tiers: {
    single: '40000000-0000-4000-8000-000000000011',
    pack10: '40000000-0000-4000-8000-000000000012',
    pack20: '40000000-0000-4000-8000-000000000013',
    pack50: '40000000-0000-4000-8000-000000000014',
  },
  zones: {
    ka: '40000000-0000-4000-8000-000000000021',
    mh: '40000000-0000-4000-8000-000000000022',
    roi: '40000000-0000-4000-8000-000000000023',
  },
  buyerAddresses: {
    buyer1: '50000000-0000-4000-8000-000000000001',
    buyer2: '50000000-0000-4000-8000-000000000002',
  },
  preorders: {
    buyer1: '60000000-0000-4000-8000-000000000001',
    buyer2: '60000000-0000-4000-8000-000000000002',
  },
  payments: {
    buyer1: '60000000-0000-4000-8000-000000000011',
    buyer2: '60000000-0000-4000-8000-000000000012',
  },
} as const;

const PII_SALT = process.env.PII_HASH_SECRET ?? 'local-dev-only';
const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');
const piiHash = (value: string): string => sha256(`${PII_SALT}:${value}`);
/** Seed rows are not encrypted with ENCRYPTION_KEY; the API re-encrypts on first edit. */
const placeholderCiphertext = (label: string): Uint8Array<ArrayBuffer> =>
  new Uint8Array(Buffer.from(`seed-placeholder:${label}`));

const SEEDED_AT = new Date('2026-12-21T12:00:00.000Z');

// ---------------------------------------------------------------------------------------------
// Categories (Plan 02 §4.1)
// ---------------------------------------------------------------------------------------------

type CategorySeed = {
  slug: string;
  name: string;
  status: 'ACTIVE' | 'HIDDEN' | 'PROHIBITED';
  fulfilmentClass?: 'AMBIENT_FOOD' | 'APPAREL' | 'HOME_NONELECTRICAL' | 'COSMETICS';
  preorderEnabled: boolean;
  complianceSchemaId?: string;
  requiredLicenceTypes?: string[];
  children?: CategorySeed[];
};

const food = (slug: string, name: string): CategorySeed => ({
  slug,
  name,
  status: 'ACTIVE',
  fulfilmentClass: 'AMBIENT_FOOD',
  preorderEnabled: true,
  complianceSchemaId: 'food_packaged@1',
  requiredLicenceTypes: ['FSSAI'],
});
const apparel = (slug: string, name: string): CategorySeed => ({
  slug,
  name,
  status: 'ACTIVE',
  fulfilmentClass: 'APPAREL',
  preorderEnabled: true,
  complianceSchemaId: 'apparel@1',
  requiredLicenceTypes: [],
});
// Home & lifestyle opens at public beta (Mar 2027): hidden and not pre-order-enabled yet.
const home = (slug: string, name: string): CategorySeed => ({
  slug,
  name,
  status: 'HIDDEN',
  fulfilmentClass: 'HOME_NONELECTRICAL',
  preorderEnabled: false,
  complianceSchemaId: 'home_nonelectrical@1',
  requiredLicenceTypes: [],
});

const CATEGORY_TREE: CategorySeed[] = [
  {
    slug: 'food',
    name: 'Food & snacks',
    status: 'ACTIVE',
    fulfilmentClass: 'AMBIENT_FOOD',
    preorderEnabled: false,
    children: [
      food('snacks', 'Snacks'),
      food('breakfast-cereals', 'Breakfast & cereals'),
      food('spreads-condiments', 'Spreads & condiments'),
      food('beverages-shelf-stable', 'Beverages (shelf-stable)'),
      food('sweets-shelf-stable', 'Sweets (shelf-stable)'),
    ],
  },
  {
    slug: 'apparel',
    name: 'Fashion & apparel',
    status: 'ACTIVE',
    fulfilmentClass: 'APPAREL',
    preorderEnabled: false,
    children: [
      apparel('tops', 'Tops'),
      apparel('bottoms', 'Bottoms'),
      apparel('outerwear', 'Outerwear'),
      apparel('accessories', 'Accessories'),
    ],
  },
  {
    slug: 'home',
    name: 'Home & lifestyle',
    status: 'HIDDEN',
    fulfilmentClass: 'HOME_NONELECTRICAL',
    preorderEnabled: false,
    children: [
      home('kitchen-dining-nonelectrical', 'Kitchen & dining (non-electrical)'),
      home('textiles', 'Home textiles'),
      home('decor', 'Décor'),
      home('storage', 'Storage'),
    ],
  },
  {
    // Phase 3 (no earlier than Q2 2027); needs the cosmetics licence workflow first.
    slug: 'beauty-personal-care',
    name: 'Beauty & personal care',
    status: 'HIDDEN',
    fulfilmentClass: 'COSMETICS',
    preorderEnabled: false,
    complianceSchemaId: 'cosmetics@1',
    requiredLicenceTypes: ['COSMETICS_MFG'],
  },
];

async function seedCategories(): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  const upsert = async (node: CategorySeed, parentId: string | null, sortOrder: number): Promise<void> => {
    const data = {
      name: node.name,
      status: node.status,
      fulfilmentClass: node.fulfilmentClass ?? null,
      preorderEnabled: node.preorderEnabled,
      complianceSchemaId: node.complianceSchemaId ?? null,
      requiredLicenceTypes: node.requiredLicenceTypes ?? [],
      sortOrder,
      parentId,
    };
    const row = await prisma.category.upsert({
      where: { slug: node.slug },
      update: data,
      create: { slug: node.slug, ...data },
    });
    ids.set(node.slug, row.id);
    for (const [index, child] of (node.children ?? []).entries()) {
      await upsert(child, row.id, index);
    }
  };
  for (const [index, root] of CATEGORY_TREE.entries()) {
    await upsert(root, null, index);
  }
  return ids;
}

// ---------------------------------------------------------------------------------------------
// Users, consents, staff
// ---------------------------------------------------------------------------------------------

type UserSeed = {
  id: string;
  name: string;
  email: string;
  phone: string;
  intent: 'BUYER' | 'SELLER';
  sellerAccess?: boolean;
  city: string;
  stateCode: string;
};

const USERS: UserSeed[] = [
  {
    id: SEED_IDS.users.staff,
    name: 'Platform Admin (demo)',
    email: 'admin@hunchlabs.example',
    phone: '+919800000001',
    intent: 'BUYER',
    city: 'Bengaluru',
    stateCode: 'KA',
  },
  {
    id: SEED_IDS.users.sellerOwner,
    name: 'Asha Rao',
    email: 'asha@korafoods.example',
    phone: '+919800000002',
    intent: 'SELLER',
    sellerAccess: true,
    city: 'Bengaluru',
    stateCode: 'KA',
  },
  {
    id: SEED_IDS.users.buyer1,
    name: 'Ravi Kumar',
    email: 'ravi.buyer@example.com',
    phone: '+919800000003',
    intent: 'BUYER',
    city: 'Bengaluru',
    stateCode: 'KA',
  },
  {
    id: SEED_IDS.users.buyer2,
    name: 'Meera Iyer',
    email: 'meera.buyer@example.com',
    phone: '+919800000004',
    intent: 'BUYER',
    city: 'Mumbai',
    stateCode: 'MH',
  },
];

async function seedUsers(): Promise<void> {
  for (const user of USERS) {
    await prisma.user.upsert({
      where: { id: user.id },
      update: {},
      create: {
        id: user.id,
        authSubjectId: user.id,
        emailNormalized: user.email.toLowerCase(),
        emailVerifiedAt: SEEDED_AT,
        phoneE164: user.phone,
        phoneVerifiedAt: SEEDED_AT,
        name: user.name,
        primaryIntent: user.intent,
        ageConfirmedAt: SEEDED_AT,
        sellerAccessGrantedAt: user.sellerAccess ? SEEDED_AT : null,
        signupMethod: 'phone_otp',
        createdAt: SEEDED_AT,
        identities: {
          create: [{ provider: 'phone', providerSubjectId: user.phone.slice(1), lastSignInAt: SEEDED_AT }],
        },
        buyerProfile: { create: { city: user.city, stateCode: user.stateCode } },
      },
    });

    const existingConsents = await prisma.consentRecord.count({ where: { subjectType: 'USER', subjectId: user.id } });
    if (existingConsents === 0) {
      await prisma.consentRecord.createMany({
        data: [
          { purpose: 'terms_of_service', noticeVersion: DEFAULT_LEGAL_DOCUMENT_VERSIONS.termsOfService },
          { purpose: 'privacy_notice', noticeVersion: DEFAULT_LEGAL_DOCUMENT_VERSIONS.privacyNotice },
        ].map((consent) => ({
          ...consent,
          userId: user.id,
          subjectType: 'USER',
          subjectId: user.id,
          channel: 'web',
          action: 'GRANTED',
          surface: 'seed',
          evidence: { source: 'seed' },
          createdAt: SEEDED_AT,
        })),
      });
    }
  }

  const staffRole = await prisma.platformRoleAssignment.findFirst({
    where: { userId: SEED_IDS.users.staff, role: 'SUPER_ADMIN', revokedAt: null },
  });
  if (!staffRole) {
    await prisma.platformRoleAssignment.create({
      data: {
        userId: SEED_IDS.users.staff,
        role: 'SUPER_ADMIN',
        grantedById: SEED_IDS.users.staff,
        reason: 'Local development bootstrap (seed)',
      },
    });
  }

  await prisma.inviteCode.upsert({
    where: { code: 'FOUNDING-DEMO' },
    update: {},
    create: {
      code: 'FOUNDING-DEMO',
      role: 'SELLER',
      cohort: 'founding-makers-demo',
      maxUses: 10,
      createdById: SEED_IDS.users.staff,
    },
  });
}

// ---------------------------------------------------------------------------------------------
// Seller organisation (VERIFIED, ESTABLISHED)
// ---------------------------------------------------------------------------------------------

const SELLER = {
  displayName: 'Kora Foods Lab',
  slug: 'kora-foods-lab',
  legalName: 'Kora Foods Lab Private Limited',
  pan: 'AAKCK4821M',
  gstin: '29AAKCK4821M1Z0',
  stateCode: 'KA',
  fssai: '11226999000123',
  supportEmail: 'support@korafoods.example',
  supportPhone: '+918000000010',
  grievanceEmail: 'grievance@korafoods.example',
} as const;

async function seedSeller(categoryIds: Map<string, string>): Promise<void> {
  const snacksId = categoryIds.get('snacks');
  if (!snacksId) throw new Error('snacks category missing');

  await prisma.organisation.upsert({
    where: { id: SEED_IDS.organisation },
    update: {},
    create: {
      id: SEED_IDS.organisation,
      displayName: SELLER.displayName,
      slug: SELLER.slug,
      slugLockedAt: SEEDED_AT,
      website: 'https://korafoods.example',
      primaryCategoryId: snacksId,
      onboardingProfile: { audienceSize: '10k-50k', channels: ['instagram', 'whatsapp'], plannedBatchMonth: '2026-12' },
      adminTags: ['demo', 'founding-maker'],
      createdById: SEED_IDS.users.sellerOwner,
      createdAt: SEEDED_AT,
    },
  });

  await prisma.membership.upsert({
    where: { organisationId_userId: { organisationId: SEED_IDS.organisation, userId: SEED_IDS.users.sellerOwner } },
    update: {},
    create: {
      id: SEED_IDS.membership,
      organisationId: SEED_IDS.organisation,
      userId: SEED_IDS.users.sellerOwner,
      role: 'OWNER',
      status: 'ACTIVE',
      joinedAt: SEEDED_AT,
    },
  });

  const address = {
    line1: '42, 3rd Cross, Indiranagar 2nd Stage',
    city: 'Bengaluru',
    district: 'Bengaluru Urban',
    stateCode: SELLER.stateCode,
    pincode: '560038',
  };
  await prisma.organisationAddress.upsert({
    where: { id: SEED_IDS.registeredAddress },
    update: {},
    create: { id: SEED_IDS.registeredAddress, organisationId: SEED_IDS.organisation, kind: 'REGISTERED', verifiedFrom: 'GSTIN', ...address },
  });
  await prisma.organisationAddress.upsert({
    where: { id: SEED_IDS.pickupAddress },
    update: {},
    create: {
      id: SEED_IDS.pickupAddress,
      organisationId: SEED_IDS.organisation,
      kind: 'PICKUP',
      line1: 'Unit 7, Peenya Industrial Area Phase 2',
      city: 'Bengaluru',
      district: 'Bengaluru Urban',
      stateCode: SELLER.stateCode,
      pincode: '560058',
      verifiedFrom: 'MANUAL',
    },
  });

  await prisma.sellerProfile.upsert({
    where: { id: SEED_IDS.sellerProfile },
    update: {},
    create: {
      id: SEED_IDS.sellerProfile,
      organisationId: SEED_IDS.organisation,
      legalEntityType: 'PRIVATE_LIMITED',
      legalName: SELLER.legalName,
      tradeName: SELLER.displayName,
      panEnc: placeholderCiphertext('pan'),
      panLast4: SELLER.pan.slice(-4),
      panHolderType: SELLER.pan.charAt(3),
      panHash: piiHash(SELLER.pan),
      gstMode: 'REGULAR',
      gstin: SELLER.gstin,
      gstStateCode: SELLER.stateCode,
      cinOrLlpin: 'U10790KA2024PTC000123',
      registeredAddressId: SEED_IDS.registeredAddress,
      pickupAddressId: SEED_IDS.pickupAddress,
      returnAddressId: SEED_IDS.pickupAddress,
      supportEmail: SELLER.supportEmail,
      supportPhoneE164: SELLER.supportPhone,
      grievanceName: 'Asha Rao',
      grievanceEmail: SELLER.grievanceEmail,
      grievancePhoneE164: SELLER.supportPhone,
      grievanceDesignation: 'Director',
      authorisedSignatoryName: 'Asha Rao',
      authorisedSignatoryDesignation: 'Director',
      verificationStatus: 'VERIFIED',
      submittedAt: new Date('2026-12-15T06:00:00.000Z'),
      verifiedAt: new Date('2026-12-17T06:00:00.000Z'),
      verifiedById: SEED_IDS.users.staff,
      tier: 'ESTABLISHED',
      maxLiveBatches: 3,
      maxBatchTargetMinor: 50_000_000n, // ₹5,00,000 (D-7)
    },
  });

  const existingChecks = await prisma.kycCheck.count({ where: { organisationId: SEED_IDS.organisation } });
  if (existingChecks === 0) {
    const passed = (checkType: 'PAN' | 'GSTIN' | 'BANK_ACCOUNT' | 'FSSAI' | 'NAME_MATCH', subjectId: string) => ({
      organisationId: SEED_IDS.organisation,
      subjectType: checkType === 'BANK_ACCOUNT' ? 'PAYOUT_ACCOUNT' : checkType === 'FSSAI' ? 'LICENCE' : 'SELLER_PROFILE',
      subjectId,
      checkType,
      provider: 'mock',
      providerRef: `mock-${checkType.toLowerCase()}-0001`,
      status: 'PASSED' as const,
      nameMatchScore: checkType === 'NAME_MATCH' || checkType === 'BANK_ACCOUNT' ? 96 : null,
      resultSummary: { source: 'seed', outcome: 'PASSED' },
      requestHash: sha256(`seed:${checkType}`),
      performedAt: new Date('2026-12-16T06:00:00.000Z'),
    });
    await prisma.kycCheck.createMany({
      data: [
        passed('PAN', SEED_IDS.sellerProfile),
        passed('GSTIN', SEED_IDS.sellerProfile),
        passed('NAME_MATCH', SEED_IDS.sellerProfile),
        passed('BANK_ACCOUNT', SEED_IDS.payoutAccount),
        passed('FSSAI', SEED_IDS.fssaiLicence),
      ],
    });
  }

  await prisma.complianceLicence.upsert({
    where: { id: SEED_IDS.fssaiLicence },
    update: {},
    create: {
      id: SEED_IDS.fssaiLicence,
      organisationId: SEED_IDS.organisation,
      licenceType: 'FSSAI',
      number: SELLER.fssai,
      issuedTo: SELLER.legalName,
      validFrom: new Date('2025-04-01T00:00:00.000Z'),
      validUntil: new Date('2030-03-31T18:29:59.000Z'),
      scope: { kindOfBusiness: 'Manufacturer', premises: 'Peenya Industrial Area, Bengaluru' },
      verificationStatus: 'VERIFIED',
    },
  });

  await prisma.payoutAccount.upsert({
    where: { id: SEED_IDS.payoutAccount },
    update: {},
    create: {
      id: SEED_IDS.payoutAccount,
      organisationId: SEED_IDS.organisation,
      accountHolderName: SELLER.legalName,
      accountNumberEnc: placeholderCiphertext('account-number'),
      accountLast4: '4821',
      ifsc: 'HDFC0001234',
      status: 'VERIFIED',
      isPrimary: true,
      verifiedAt: new Date('2026-12-16T06:00:00.000Z'),
      coolingOffUntil: new Date('2026-12-19T06:00:00.000Z'),
      createdById: SEED_IDS.users.sellerOwner,
    },
  });

  await prisma.providerLinkedAccount.upsert({
    where: { id: SEED_IDS.linkedAccount },
    update: {},
    create: {
      id: SEED_IDS.linkedAccount,
      organisationId: SEED_IDS.organisation,
      provider: 'mock',
      providerAccountId: 'acc_mock_kora_0001',
      status: 'ACTIVATED',
      payoutAccountId: SEED_IDS.payoutAccount,
      activatedAt: new Date('2026-12-17T06:00:00.000Z'),
    },
  });

  const agreements = await prisma.agreementAcceptance.count({ where: { organisationId: SEED_IDS.organisation } });
  if (agreements === 0) {
    await prisma.agreementAcceptance.createMany({
      data: ['seller_agreement', 'cp_ecom_rule6_undertaking', 'pa_submerchant_terms'].map((documentCode) => ({
        userId: SEED_IDS.users.sellerOwner,
        organisationId: SEED_IDS.organisation,
        documentCode,
        documentVersion: '2026-12-v1',
        acceptedAt: new Date('2026-12-15T05:00:00.000Z'),
        ipHash: piiHash('127.0.0.1'),
        userAgentHash: piiHash('seed'),
      })),
    });
  }
}

// ---------------------------------------------------------------------------------------------
// Platform fee book, product, batch
// ---------------------------------------------------------------------------------------------

async function seedPriceBook(): Promise<void> {
  await prisma.priceBook.upsert({
    where: { id: SEED_IDS.priceBook },
    update: {},
    create: {
      id: SEED_IDS.priceBook,
      code: 'PLATFORM_FEES_IN',
      countryCode: 'IN',
      currency: 'INR',
      version: 1,
      status: 'ACTIVE',
      effectiveFrom: new Date('2026-12-01T00:00:00.000Z'),
      createdById: SEED_IDS.users.staff,
      items: {
        create: [
          {
            itemCode: 'SUCCESS_FEE',
            name: 'Success fee (all-in)',
            description: 'Charged on dispatched GMV only; failed batches pay nothing (Plan 02 §6.5, D-3)',
            billingUnit: 'PERCENT_OF_DISPATCHED_GMV',
            rateBps: 600,
            taxCode: 'GST_18',
          },
          {
            itemCode: 'LISTING_FEE',
            name: 'Listing fee',
            description: 'Not charged at launch (D-3); kept at ₹0 for future use',
            billingUnit: 'BATCH',
            unitPriceMinor: 0n,
            taxCode: 'GST_18',
          },
        ],
      },
    },
  });
}

const PRODUCT = {
  title: 'Baked Millet Chips',
  hsnCode: '19059090',
  gstRateBps: 500,
  mrpPerPouchMinor: 5_500n, // ₹55 printed MRP per 60 g pouch
} as const;

export const FOOD_COMPLIANCE_ATTRIBUTES = {
  manufacturerName: SELLER.legalName,
  manufacturerAddress: 'Unit 7, Peenya Industrial Area Phase 2, Bengaluru, Karnataka 560058',
  consumerCareEmail: SELLER.supportEmail,
  consumerCarePhoneE164: SELLER.supportPhone,
  countryOfOrigin: 'IN',
  fssaiLicenceNumber: SELLER.fssai,
  ingredients: ['Ragi flour (40%)', 'Jowar flour (30%)', 'Rice bran oil', 'Peri-peri seasoning', 'Salt'],
  allergens: ['May contain sesame'],
  vegMark: 'VEG',
  nutrition: {
    basis: 'PER_100G',
    energyKcal: 452,
    proteinG: 9.1,
    carbohydrateG: 64,
    totalSugarsG: 2.1,
    addedSugarsG: 0,
    totalFatG: 17.5,
    saturatedFatG: 3.2,
    transFatG: 0,
    sodiumMg: 610,
  },
  storageInstructions: 'Store in a cool, dry place. Consume within 3 days of opening.',
  bestBeforeText: 'Best before 6 months from manufacture',
  shelfLifeDays: 180,
  returnPolicyCode: 'FOOD_DAMAGE_ONLY_48H',
} as const;

async function seedProduct(categoryIds: Map<string, string>): Promise<void> {
  const snacksId = categoryIds.get('snacks');
  if (!snacksId) throw new Error('snacks category missing');

  await prisma.product.upsert({
    where: { id: SEED_IDS.product },
    update: {},
    create: {
      id: SEED_IDS.product,
      organisationId: SEED_IDS.organisation,
      categoryId: snacksId,
      slug: 'baked-millet-chips',
      title: PRODUCT.title,
      brandName: SELLER.displayName,
      shortDescription: 'Crunchy baked ragi and jowar chips with peri-peri seasoning. Never fried.',
      description:
        'Small-batch baked millet chips made with **ragi** and **jowar** from Karnataka farmer collectives.\n\n' +
        '- Baked, not fried\n- No added MSG\n- 60 g resealable pouch',
      story: 'We started baking millet chips in our home kitchen in 2023. This batch funds our first co-packer run.',
      countryOfOrigin: 'IN',
      hsnCode: PRODUCT.hsnCode,
      gstRateBps: PRODUCT.gstRateBps,
      manufacturerName: SELLER.legalName,
      manufacturerAddress: 'Unit 7, Peenya Industrial Area Phase 2, Bengaluru, Karnataka 560058',
      complianceSchemaId: 'food_packaged@1',
      complianceSchemaVersion: 1,
      // Validates against `foodPackagedComplianceSchema` (@hunchlabs/contracts, food_packaged@1).
      complianceAttributes: FOOD_COMPLIANCE_ATTRIBUTES,
      claims: ['Baked, not fried'],
      status: 'APPROVED',
      approvedRevision: 1,
      currentRevision: 1,
      submittedAt: new Date('2026-12-17T08:00:00.000Z'),
      approvedAt: new Date('2026-12-18T08:00:00.000Z'),
      createdById: SEED_IDS.users.sellerOwner,
      variants: {
        create: [
          {
            id: SEED_IDS.variant,
            sku: 'KORA-MILLET-PERI-60G',
            name: '60 g pouch',
            attributes: { flavour: 'Peri-peri' },
            netQuantityValue: 60,
            netQuantityUnit: 'g',
            mrpMinor: PRODUCT.mrpPerPouchMinor,
            shippingWeightGrams: 75,
            lengthMm: 200,
            widthMm: 140,
            heightMm: 40,
          },
        ],
      },
    },
  });
}

const TIERS = [
  { id: SEED_IDS.tiers.single, code: 'SINGLE', label: 'Single pouch', unitsPerItem: 1, priceMinor: 4_900n, maxQtyPerBuyer: 10 },
  { id: SEED_IDS.tiers.pack10, code: 'PACK_10', label: '10-pack Starter Carton', unitsPerItem: 10, priceMinor: 49_000n, maxQtyPerBuyer: 5 },
  { id: SEED_IDS.tiers.pack20, code: 'PACK_20', label: '20-pack Family Carton', unitsPerItem: 20, priceMinor: 94_000n, maxQtyPerBuyer: 5 },
  { id: SEED_IDS.tiers.pack50, code: 'PACK_50', label: '50-pack Office Box', unitsPerItem: 50, priceMinor: 225_000n, maxQtyPerBuyer: 2 },
] as const;

const ZONES = [
  { id: SEED_IDS.zones.ka, code: 'KA', label: 'Karnataka', rule: { states: ['KA'] }, deliveryFeeMinor: 0n, estTransitDays: 3 },
  { id: SEED_IDS.zones.mh, code: 'MH', label: 'Maharashtra', rule: { states: ['MH'] }, deliveryFeeMinor: 4_000n, estTransitDays: 5 },
  { id: SEED_IDS.zones.roi, code: 'ROI', label: 'Rest of India', rule: { pincodePrefixes: ['1', '2', '3', '4', '5', '6', '7', '8', '9'] }, deliveryFeeMinor: 6_000n, estTransitDays: 7 },
] as const;

const DAY_MS = 24 * 60 * 60 * 1000;
// Cutoff is 23:59:59 IST of a date (Plan 02 §5.1). 2027-01-19 23:59:59 IST = 18:29:59 UTC.
const OPENS_AT = new Date('2026-12-21T18:30:00.000Z'); // 22 Dec 2026 00:00 IST
const CUTOFF_AT = new Date('2027-01-19T18:29:59.000Z');
const plusDays = (date: Date, days: number): Date => new Date(date.getTime() + days * DAY_MS);
// Same offsets as the plan example (cutoff 28 Feb → production 3 Mar, dispatch 20–31 Mar, deadline 7 Apr).
const TERMS = {
  targetCapitalMinor: 24_500_000n, // ₹2,45,000
  moqUnits: 5_000,
  maxUnits: 7_500,
  maxUnitsPerBuyer: 100,
  opensAt: OPENS_AT,
  cutoffAt: CUTOFF_AT,
  estProductionStartAt: plusDays(CUTOFF_AT, 3),
  estDispatchFrom: plusDays(CUTOFF_AT, 20),
  estDispatchBy: plusDays(CUTOFF_AT, 31),
  dispatchDeadlineAt: plusDays(CUTOFF_AT, 38),
  refundPolicyCode: 'PLATFORM_STANDARD_V1',
  returnPolicyCode: 'FOOD_DAMAGE_ONLY_48H',
  returnWindowDays: 2,
  // ESTABLISHED: Tranche A ≤ 50 % against a supplier PO, B 40 % at dispatch, C 10 % holdback.
  advanceBps: 5_000,
  dispatchBps: 4_000,
  holdbackBps: 1_000,
  advanceRequiresPo: true,
  buyerProtectionCapMinor: 500_000n, // ₹5,000
  maxPreorderTotalMinor: 1_000_000n, // ₹10,000 on advance batches
  commissionBps: 600,
  buyerTermsDocVersion: DEFAULT_LEGAL_DOCUMENT_VERSIONS.termsOfService,
} as const;

function buildTermsSnapshot(): Record<string, unknown> {
  const n = (value: bigint): number => Number(value);
  return {
    schema: 'batch_terms_snapshot@1',
    version: { major: 1, minor: 0 },
    seller: {
      displayName: SELLER.displayName,
      legalName: SELLER.legalName,
      gstin: SELLER.gstin,
      fssaiLicenceNumber: SELLER.fssai,
      registeredAddress: '42, 3rd Cross, Indiranagar 2nd Stage, Bengaluru, Karnataka 560038',
      supportEmail: SELLER.supportEmail,
      supportPhone: SELLER.supportPhone,
      grievanceOfficer: { name: 'Asha Rao', designation: 'Director', email: SELLER.grievanceEmail, phone: SELLER.supportPhone },
    },
    product: {
      title: PRODUCT.title,
      variant: '60 g pouch',
      netQuantity: '60 g',
      mrpMinor: n(PRODUCT.mrpPerPouchMinor),
      countryOfOrigin: 'IN',
      hsnCode: PRODUCT.hsnCode,
      gstRateBps: PRODUCT.gstRateBps,
      shelfLife: '6 months from manufacture',
    },
    currency: 'INR',
    targetCapitalMinor: n(TERMS.targetCapitalMinor),
    moqUnits: TERMS.moqUnits,
    maxUnits: TERMS.maxUnits,
    maxUnitsPerBuyer: TERMS.maxUnitsPerBuyer,
    tiers: TIERS.map((tier) => ({
      code: tier.code,
      label: tier.label,
      unitsPerItem: tier.unitsPerItem,
      priceMinor: n(tier.priceMinor),
      mrpMinor: n(PRODUCT.mrpPerPouchMinor) * tier.unitsPerItem,
      maxQtyPerBuyer: tier.maxQtyPerBuyer,
    })),
    zones: ZONES.map((zone) => ({ code: zone.code, label: zone.label, rule: zone.rule, deliveryFeeMinor: n(zone.deliveryFeeMinor), estTransitDays: zone.estTransitDays })),
    dates: {
      opensAt: TERMS.opensAt.toISOString(),
      cutoffAt: TERMS.cutoffAt.toISOString(),
      estProductionStartAt: TERMS.estProductionStartAt.toISOString(),
      estDispatchFrom: TERMS.estDispatchFrom.toISOString(),
      estDispatchBy: TERMS.estDispatchBy.toISOString(),
      dispatchDeadlineAt: TERMS.dispatchDeadlineAt.toISOString(),
    },
    policies: {
      refundPolicyCode: TERMS.refundPolicyCode,
      returnPolicyCode: TERMS.returnPolicyCode,
      returnWindowDays: TERMS.returnWindowDays,
      fundingRule: 'If committed pre-orders reach the target by the cutoff the batch is produced; otherwise every buyer is refunded in full.',
    },
    releasePolicy: {
      advanceBps: TERMS.advanceBps,
      dispatchBps: TERMS.dispatchBps,
      holdbackBps: TERMS.holdbackBps,
      advanceRequiresPo: TERMS.advanceRequiresPo,
      buyerProtectionCapMinor: n(TERMS.buyerProtectionCapMinor),
      maxPreorderTotalMinor: n(TERMS.maxPreorderTotalMinor),
    },
    platform: { feeBook: 'PLATFORM_FEES_IN@1', commissionBps: TERMS.commissionBps, buyerTermsDocVersion: TERMS.buyerTermsDocVersion },
    sellerAcknowledgedNetProceedsPreview: true,
  };
}

async function seedBatch(): Promise<string> {
  const existing = await prisma.batch.findUnique({ where: { id: SEED_IDS.batch } });
  const snapshot = buildTermsSnapshot();
  const checksum = sha256(canonicalJson(snapshot));
  if (existing) return checksum;

  await prisma.$transaction(async (tx) => {
    await tx.batch.create({
      data: {
        id: SEED_IDS.batch,
        organisationId: SEED_IDS.organisation,
        productId: SEED_IDS.product,
        number: 1,
        publicCode: 'KORA0001',
        status: 'DRAFT',
        paymentMode: 'HELD_UPFRONT',
        createdById: SEED_IDS.users.sellerOwner,
      },
    });

    // Terms are written as DRAFT with their tiers and zones, then published (the trigger
    // freezes children of non-DRAFT versions).
    await tx.batchTermsVersion.create({
      data: {
        id: SEED_IDS.termsVersion,
        batchId: SEED_IDS.batch,
        organisationId: SEED_IDS.organisation,
        major: 1,
        minor: 0,
        status: 'DRAFT',
        targetCapitalMinor: TERMS.targetCapitalMinor,
        moqUnits: TERMS.moqUnits,
        maxUnits: TERMS.maxUnits,
        maxUnitsPerBuyer: TERMS.maxUnitsPerBuyer,
        opensAt: TERMS.opensAt,
        cutoffAt: TERMS.cutoffAt,
        estProductionStartAt: TERMS.estProductionStartAt,
        estDispatchFrom: TERMS.estDispatchFrom,
        estDispatchBy: TERMS.estDispatchBy,
        dispatchDeadlineAt: TERMS.dispatchDeadlineAt,
        refundPolicyCode: TERMS.refundPolicyCode,
        returnPolicyCode: TERMS.returnPolicyCode,
        returnWindowDays: TERMS.returnWindowDays,
        advanceBps: TERMS.advanceBps,
        dispatchBps: TERMS.dispatchBps,
        holdbackBps: TERMS.holdbackBps,
        advanceRequiresPo: TERMS.advanceRequiresPo,
        buyerProtectionCapMinor: TERMS.buyerProtectionCapMinor,
        maxPreorderTotalMinor: TERMS.maxPreorderTotalMinor,
        platformFeeBookId: SEED_IDS.priceBook,
        platformFeeBookVersion: 1,
        commissionBps: TERMS.commissionBps,
        buyerTermsDocVersion: TERMS.buyerTermsDocVersion,
        snapshot: snapshot as Prisma.InputJsonValue,
      },
    });

    await tx.batchTier.createMany({
      data: TIERS.map((tier, index) => ({
        id: tier.id,
        termsVersionId: SEED_IDS.termsVersion,
        batchId: SEED_IDS.batch,
        organisationId: SEED_IDS.organisation,
        variantId: SEED_IDS.variant,
        code: tier.code,
        label: tier.label,
        unitsPerItem: tier.unitsPerItem,
        priceMinor: tier.priceMinor,
        mrpMinor: PRODUCT.mrpPerPouchMinor * BigInt(tier.unitsPerItem),
        maxQtyPerBuyer: tier.maxQtyPerBuyer,
        sortOrder: index,
      })),
    });
    await tx.batchDeliveryZone.createMany({
      data: ZONES.map((zone, index) => ({
        id: zone.id,
        termsVersionId: SEED_IDS.termsVersion,
        batchId: SEED_IDS.batch,
        organisationId: SEED_IDS.organisation,
        code: zone.code,
        label: zone.label,
        rule: zone.rule,
        deliveryFeeMinor: zone.deliveryFeeMinor,
        estTransitDays: zone.estTransitDays,
        sortOrder: index,
      })),
    });

    const publishedAt = new Date('2026-12-20T10:00:00.000Z');
    await tx.batchTermsVersion.update({
      where: { id: SEED_IDS.termsVersion },
      data: { status: 'PUBLISHED', checksumSha256: checksum, publishedAt, publishedById: SEED_IDS.users.sellerOwner },
    });
    await tx.batch.update({
      where: { id: SEED_IDS.batch },
      data: {
        status: 'LIVE',
        currentTermsVersionId: SEED_IDS.termsVersion,
        maxUnits: TERMS.maxUnits,
        publishedAt,
        openedAt: TERMS.opensAt,
        adminTags: ['demo'],
      },
    });
  });
  return checksum;
}

// ---------------------------------------------------------------------------------------------
// Buyers' pre-orders, payments, ledger
// ---------------------------------------------------------------------------------------------

type PreorderSeed = {
  key: 'buyer1' | 'buyer2';
  userId: string;
  number: string;
  tier: (typeof TIERS)[number];
  quantity: number;
  zone: (typeof ZONES)[number];
  address: { name: string; phoneE164: string; line1: string; city: string; district: string; stateCode: string; pincode: string };
  confirmedAt: Date;
};

const PREORDERS: PreorderSeed[] = [
  {
    key: 'buyer1',
    userId: SEED_IDS.users.buyer1,
    number: 'HL-PO-26-000001',
    tier: TIERS[1],
    quantity: 1,
    zone: ZONES[0],
    address: { name: 'Ravi Kumar', phoneE164: '+919800000003', line1: '12, MG Road', city: 'Bengaluru', district: 'Bengaluru Urban', stateCode: 'KA', pincode: '560001' },
    confirmedAt: new Date('2026-12-22T04:15:00.000Z'),
  },
  {
    key: 'buyer2',
    userId: SEED_IDS.users.buyer2,
    number: 'HL-PO-26-000002',
    tier: TIERS[2],
    quantity: 1,
    zone: ZONES[1],
    address: { name: 'Meera Iyer', phoneE164: '+919800000004', line1: '5, Marine Drive', city: 'Mumbai', district: 'Mumbai', stateCode: 'MH', pincode: '400001' },
    confirmedAt: new Date('2026-12-22T09:40:00.000Z'),
  },
];

async function seedPreorders(termsChecksum: string): Promise<void> {
  for (const seed of PREORDERS) {
    const preorderId = SEED_IDS.preorders[seed.key];
    const paymentId = SEED_IDS.payments[seed.key];
    const addressId = SEED_IDS.buyerAddresses[seed.key];

    await prisma.address.upsert({
      where: { id: addressId },
      update: {},
      create: {
        id: addressId,
        userId: seed.userId,
        label: 'Home',
        ...seed.address,
        normalisedHash: piiHash(`${seed.address.line1}|${seed.address.pincode}`.toLowerCase()),
        isDefault: true,
      },
    });

    if (await prisma.preorder.findUnique({ where: { id: preorderId } })) continue;

    const lineTotalMinor = seed.tier.priceMinor * BigInt(seed.quantity);
    const units = seed.tier.unitsPerItem * seed.quantity;
    const totalMinor = lineTotalMinor + seed.zone.deliveryFeeMinor;

    await prisma.$transaction(async (tx) => {
      await tx.preorder.create({
        data: {
          id: preorderId,
          number: seed.number,
          batchId: SEED_IDS.batch,
          organisationId: SEED_IDS.organisation,
          termsVersionId: SEED_IDS.termsVersion,
          termsChecksumSha256: termsChecksum,
          buyerUserId: seed.userId,
          addressId,
          shippingAddressSnapshot: seed.address,
          deliveryZoneCode: seed.zone.code,
          buyerStateCode: seed.address.stateCode,
          status: 'CONFIRMED',
          itemsSubtotalMinor: lineTotalMinor,
          deliveryFeeMinor: seed.zone.deliveryFeeMinor,
          totalMinor,
          units,
          paidMinor: totalMinor,
          confirmedAt: seed.confirmedAt,
          attribution: { channel: 'instagram', utmSource: 'instagram', utmMedium: 'social', utmCampaign: 'kora-batch-1' },
          idempotencyKey: `seed-preorder-${seed.key}`,
          createdAt: seed.confirmedAt,
          items: {
            create: [
              {
                tierId: seed.tier.id,
                variantId: SEED_IDS.variant,
                quantity: seed.quantity,
                unitsPerItem: seed.tier.unitsPerItem,
                unitPriceMinor: seed.tier.priceMinor,
                lineTotalMinor,
                hsnCode: PRODUCT.hsnCode,
                gstRateBps: PRODUCT.gstRateBps,
              },
            ],
          },
        },
      });

      await tx.payment.create({
        data: {
          id: paymentId,
          purpose: 'PREORDER',
          organisationId: SEED_IDS.organisation,
          preorderId,
          provider: 'mock',
          providerOrderId: `order_mock_${seed.key}`,
          providerPaymentId: `pay_mock_${seed.key}`,
          method: 'upi',
          amountMinor: totalMinor,
          status: 'CAPTURED',
          authorizedAt: seed.confirmedAt,
          capturedAt: seed.confirmedAt,
          idempotencyKey: `seed-payment-${seed.key}`,
        },
      });

      // PAYMENT_CAPTURED: Dr PROVIDER_CLEARING / Cr BUYER_LIABILITY (signed: +debit, −credit).
      await tx.ledgerJournal.create({
        data: {
          batchId: SEED_IDS.batch,
          organisationId: SEED_IDS.organisation,
          type: 'PAYMENT_CAPTURED',
          referenceType: 'PAYMENT',
          referenceId: paymentId,
          idempotencyKey: `payment_captured:${paymentId}`,
          occurredAt: seed.confirmedAt,
          entries: {
            create: [
              { account: 'PROVIDER_CLEARING', batchId: SEED_IDS.batch, preorderId, organisationId: SEED_IDS.organisation, amountMinor: totalMinor },
              { account: 'BUYER_LIABILITY', batchId: SEED_IDS.batch, preorderId, organisationId: SEED_IDS.organisation, amountMinor: -totalMinor },
            ],
          },
        },
      });

      await tx.batch.update({
        where: { id: SEED_IDS.batch },
        data: {
          committedUnits: { increment: units },
          committedCapitalMinor: { increment: lineTotalMinor },
          confirmedPreorderCount: { increment: 1 },
        },
      });
    });
  }
}

async function seedPincodes(): Promise<void> {
  const rows = [
    { pincode: '560001', district: 'Bengaluru Urban', stateCode: 'KA' },
    { pincode: '560038', district: 'Bengaluru Urban', stateCode: 'KA' },
    { pincode: '560058', district: 'Bengaluru Urban', stateCode: 'KA' },
    { pincode: '400001', district: 'Mumbai', stateCode: 'MH' },
    { pincode: '110001', district: 'New Delhi', stateCode: 'DL' },
  ];
  await prisma.pincodeDirectory.createMany({ data: rows, skipDuplicates: true });
}

async function main(): Promise<void> {
  const categoryIds = await seedCategories();
  await seedUsers();
  await seedSeller(categoryIds);
  await seedPriceBook();
  await seedProduct(categoryIds);
  await seedPincodes();
  const checksum = await seedBatch();
  await seedPreorders(checksum);

  const batch = await prisma.batch.findUniqueOrThrow({ where: { id: SEED_IDS.batch } });
  console.log(
    `Seeded: ${categoryIds.size} categories, ${USERS.length} users, org ${SELLER.slug}, batch ${batch.publicCode} ` +
      `(${batch.status}, committed ₹${Number(batch.committedCapitalMinor) / 100} of ₹${Number(TERMS.targetCapitalMinor) / 100}, ` +
      `${batch.confirmedPreorderCount} pre-orders).`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

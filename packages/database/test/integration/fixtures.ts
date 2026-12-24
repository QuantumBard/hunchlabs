import { randomUUID } from 'node:crypto';

import type { Prisma, PrismaClient } from '@prisma/client';

const sha = (n: number): string => n.toString(16).padStart(64, '0');
const short = (): string => randomUUID().slice(0, 8);

export interface World {
  userId: string;
  organisationId: string;
  productId: string;
  variantId: string;
  priceBookId: string;
  batchId: string;
  termsVersionId: string;
  tierId: string;
  zoneCode: string;
}

/** Base batch-terms row (valid against every CHECK constraint). */
export function termsData(world: Pick<World, 'batchId' | 'organisationId' | 'priceBookId'>, overrides: Partial<Prisma.BatchTermsVersionUncheckedCreateInput> = {}): Prisma.BatchTermsVersionUncheckedCreateInput {
  const cutoff = new Date('2027-01-19T18:29:59.000Z');
  const day = 86_400_000;
  return {
    batchId: world.batchId,
    organisationId: world.organisationId,
    major: 1,
    minor: 0,
    targetCapitalMinor: 1_000_000n,
    moqUnits: 100,
    maxUnits: 200,
    maxUnitsPerBuyer: 20,
    opensAt: new Date('2026-12-21T18:30:00.000Z'),
    cutoffAt: cutoff,
    estProductionStartAt: new Date(cutoff.getTime() + 3 * day),
    estDispatchFrom: new Date(cutoff.getTime() + 20 * day),
    estDispatchBy: new Date(cutoff.getTime() + 31 * day),
    dispatchDeadlineAt: new Date(cutoff.getTime() + 38 * day),
    refundPolicyCode: 'PLATFORM_STANDARD_V1',
    returnPolicyCode: 'FOOD_DAMAGE_ONLY_48H',
    advanceBps: 0,
    dispatchBps: 9000,
    holdbackBps: 1000,
    platformFeeBookId: world.priceBookId,
    platformFeeBookVersion: 1,
    commissionBps: 600,
    buyerTermsDocVersion: 'tos-test',
    ...overrides,
  };
}

/** Creates a seller org with an APPROVED product and a LIVE batch on a PUBLISHED terms version. */
export async function createWorld(prisma: PrismaClient): Promise<World> {
  const userId = randomUUID();
  const organisationId = randomUUID();
  const productId = randomUUID();
  const variantId = randomUUID();
  const priceBookId = randomUUID();
  const batchId = randomUUID();
  const termsVersionId = randomUUID();
  const tierId = randomUUID();
  const tag = short();

  await prisma.user.create({ data: { id: userId, authSubjectId: userId, name: `Fixture ${tag}` } });
  const category = await prisma.category.upsert({
    where: { slug: 'fixture-snacks' },
    update: {},
    create: { slug: 'fixture-snacks', name: 'Fixture snacks', preorderEnabled: true, fulfilmentClass: 'AMBIENT_FOOD' },
  });
  await prisma.organisation.create({
    data: { id: organisationId, displayName: `Fixture ${tag}`, slug: `fixture-${tag}`, createdById: userId },
  });
  await prisma.sellerProfile.create({
    data: { organisationId, legalEntityType: 'PRIVATE_LIMITED', gstStateCode: 'KA', gstMode: 'REGULAR' },
  });
  await prisma.priceBook.create({
    data: { id: priceBookId, code: `FIXTURE_${tag}`, version: 1, status: 'ACTIVE', effectiveFrom: new Date(), createdById: userId },
  });
  await prisma.product.create({
    data: {
      id: productId,
      organisationId,
      categoryId: category.id,
      slug: `chips-${tag}`,
      title: 'Fixture chips',
      brandName: 'Fixture',
      shortDescription: 'Fixture product',
      description: 'Fixture product',
      hsnCode: '19059090',
      gstRateBps: 500,
      manufacturerName: 'Fixture Pvt Ltd',
      manufacturerAddress: 'Bengaluru',
      status: 'APPROVED',
      createdById: userId,
      variants: {
        create: {
          id: variantId,
          sku: `SKU-${tag}`,
          name: '60 g pouch',
          netQuantityValue: 60,
          netQuantityUnit: 'g',
          mrpMinor: 5_500n,
          shippingWeightGrams: 75,
          lengthMm: 200,
          widthMm: 140,
          heightMm: 40,
        },
      },
    },
  });
  await prisma.batch.create({
    data: { id: batchId, organisationId, productId, number: 1, publicCode: `F${tag}`.toUpperCase(), createdById: userId },
  });
  await prisma.batchTermsVersion.create({ data: { id: termsVersionId, ...termsData({ batchId, organisationId, priceBookId }) } });
  await prisma.batchTier.create({
    data: {
      id: tierId,
      termsVersionId,
      batchId,
      organisationId,
      variantId,
      code: 'PACK_10',
      label: '10-pack',
      unitsPerItem: 10,
      priceMinor: 49_000n,
      mrpMinor: 55_000n,
      maxQtyPerBuyer: 2,
    },
  });
  await prisma.batchDeliveryZone.create({
    data: { termsVersionId, batchId, organisationId, code: 'KA', label: 'Karnataka', rule: { states: ['KA'] }, deliveryFeeMinor: 0n, estTransitDays: 3 },
  });
  await prisma.batchTermsVersion.update({
    where: { id: termsVersionId },
    data: { status: 'PUBLISHED', checksumSha256: sha(1), publishedAt: new Date() },
  });
  await prisma.batch.update({
    where: { id: batchId },
    data: { status: 'LIVE', currentTermsVersionId: termsVersionId, maxUnits: 200 },
  });
  return { userId, organisationId, productId, variantId, priceBookId, batchId, termsVersionId, tierId, zoneCode: 'KA' };
}

/** A valid pre-order create payload for the world (1 × 10-pack, free delivery). */
export function preorderData(world: World, overrides: Partial<Prisma.PreorderUncheckedCreateInput> = {}): Prisma.PreorderUncheckedCreateInput {
  const tag = short();
  return {
    number: `HL-PO-T-${tag}`,
    batchId: world.batchId,
    organisationId: world.organisationId,
    termsVersionId: world.termsVersionId,
    termsChecksumSha256: sha(1),
    buyerUserId: world.userId,
    shippingAddressSnapshot: { city: 'Bengaluru' },
    deliveryZoneCode: world.zoneCode,
    buyerStateCode: 'KA',
    itemsSubtotalMinor: 49_000n,
    deliveryFeeMinor: 0n,
    totalMinor: 49_000n,
    units: 10,
    idempotencyKey: `test-${tag}`,
    items: {
      create: [
        {
          tierId: world.tierId,
          variantId: world.variantId,
          quantity: 1,
          unitsPerItem: 10,
          unitPriceMinor: 49_000n,
          lineTotalMinor: 49_000n,
          hsnCode: '19059090',
          gstRateBps: 500,
        },
      ],
    },
    ...overrides,
  };
}

export const randomId = randomUUID;

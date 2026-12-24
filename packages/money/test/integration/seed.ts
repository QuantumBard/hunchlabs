import { randomBytes, randomUUID } from 'node:crypto';

import { createPrismaClient, type PrismaClient } from '@hunchlabs/database';

import {
  createMoneyContext,
  type MoneyActor,
  type MoneyConfig,
  type MoneyContext,
  MockNotificationAdapter,
  MockPaymentProvider,
  sha256Hex,
} from '../../src/index.js';
import { MOCK_SECRETS, testConfig } from '../unit/helpers.js';

export const ENCRYPTION_KEY = 'test-encryption-key-test-encryption-key';

let shared: PrismaClient | null = null;
export function db(): PrismaClient {
  shared ??= createPrismaClient(process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL);
  return shared;
}

export interface TestWorld {
  ctx: MoneyContext;
  mock: MockPaymentProvider;
  notifier: MockNotificationAdapter;
  errors: string[];
  /** Test clock shared by the engine and the mock provider (webhook timestamps stay consistent). */
  clock: { now(): Date; advance(ms: number): Date; set(at: Date): void };
}

export function world(config: Partial<MoneyConfig> = {}): TestWorld {
  let at = Date.now();
  const now = () => new Date(at);
  const clock = {
    now,
    advance(ms: number) {
      at += ms;
      return now();
    },
    set(next: Date) {
      at = next.getTime();
    },
  };
  const mock = new MockPaymentProvider({ ...MOCK_SECRETS, now });
  const notifier = new MockNotificationAdapter();
  const errors: string[] = [];
  const ctx = createMoneyContext({
    db: db(),
    provider: mock,
    config: testConfig(config),
    encryptionKey: ENCRYPTION_KEY,
    notifier,
    now,
    logger: { info: () => undefined, warn: (m, meta) => errors.push(`${m} ${JSON.stringify(meta ?? {})}`), error: (m, meta) => errors.push(`${m} ${JSON.stringify(meta ?? {})}`) },
  });
  return { ctx, mock, notifier, errors, clock };
}

export const DAY_MS = 86_400_000;

const suffix = () => randomBytes(5).toString('hex');
const phone = () => `+9199${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

export async function createUser(name = 'Test Buyer'): Promise<{ id: string; phoneE164: string }> {
  const user = await db().user.create({
    data: { id: randomUUID(), authSubjectId: randomUUID(), phoneE164: phone(), emailNormalized: `u-${suffix()}@example.test`, name },
    select: { id: true, phoneE164: true },
  });
  return { id: user.id, phoneE164: user.phoneE164 as string };
}

export const actorOf = (userId: string, type: MoneyActor['type'] = 'USER'): MoneyActor & { userId: string } => ({ userId, type, requestId: `test:${suffix()}` });

export interface SeededBatch {
  organisationId: string;
  ownerId: string;
  batchId: string;
  termsVersionId: string;
  tierId: string;
  tierPriceMinor: bigint;
  linkedAccountRef: string;
  payoutAccountId: string;
}

export interface BatchOptions {
  advanceBps?: number;
  dispatchBps?: number;
  holdbackBps?: number;
  targetCapitalMinor?: bigint;
  maxUnits?: number;
  maxUnitsPerBuyer?: number;
  priceMinor?: bigint;
  deliveryFeeMinor?: bigint;
  tier?: 'NEW' | 'ESTABLISHED' | 'TRUSTED';
  maxPreorderTotalMinor?: bigint | null;
  linkedAccountStatus?: 'ACTIVATED' | 'UNDER_REVIEW';
}

/**
 * A LIVE batch of a verified, registered (REGULAR, KA) seller: one tier, one KA delivery zone,
 * a verified payout account and an activated mock linked account.
 */
export async function seedBatch(options: BatchOptions = {}): Promise<SeededBatch> {
  const prisma = db();
  const owner = await createUser('Seller Owner');
  const s = suffix();
  const org = await prisma.organisation.create({ data: { displayName: `Maker ${s}`, slug: `maker-${s}`, createdById: owner.id }, select: { id: true } });
  await prisma.membership.create({ data: { organisationId: org.id, userId: owner.id, role: 'OWNER' } });
  await prisma.sellerProfile.create({
    data: {
      organisationId: org.id,
      legalEntityType: 'PRIVATE_LIMITED',
      legalName: `Maker ${s} Private Limited`,
      gstMode: 'REGULAR',
      gstStateCode: 'KA',
      tier: options.tier ?? 'NEW',
      supportEmail: `support-${s}@example.test`,
      supportPhoneE164: phone(),
      verificationStatus: 'VERIFIED',
      verifiedAt: new Date(),
    },
  });
  const category = await prisma.category.create({ data: { slug: `cat-${s}`, name: `Snacks ${s}` }, select: { id: true } });
  const product = await prisma.product.create({
    data: {
      organisationId: org.id,
      categoryId: category.id,
      slug: `millet-${s}`,
      title: 'Millet crackers',
      brandName: 'Maker',
      shortDescription: 'Crunchy',
      description: 'Baked millet crackers',
      hsnCode: '19059090',
      gstRateBps: 500,
      manufacturerName: 'Maker',
      manufacturerAddress: 'Bengaluru',
      createdById: owner.id,
    },
    select: { id: true },
  });
  const variant = await prisma.productVariant.create({
    data: { organisationId: org.id, productId: product.id, sku: `SKU-${s}`, name: '10-pack', netQuantityValue: 10, netQuantityUnit: 'PIECE', mrpMinor: 60_000n, shippingWeightGrams: 500, lengthMm: 200, widthMm: 100, heightMm: 50 },
    select: { id: true },
  });
  const book = await prisma.priceBook.create({ data: { code: `fees-${s}`, version: 1, effectiveFrom: new Date('2026-01-01T00:00:00Z'), createdById: owner.id, status: 'ACTIVE' }, select: { id: true } });
  const batch = await prisma.batch.create({
    data: { organisationId: org.id, productId: product.id, number: 1, publicCode: `B${s}`.toUpperCase().slice(0, 12), createdById: owner.id, status: 'LIVE', paymentMode: 'HELD_UPFRONT', maxUnits: options.maxUnits ?? 10_000, openedAt: new Date() },
    select: { id: true },
  });
  const now = Date.now();
  const day = 86_400_000;
  const advanceBps = options.advanceBps ?? 3000;
  const holdbackBps = options.holdbackBps ?? 1000;
  const terms = await prisma.batchTermsVersion.create({
    data: {
      batchId: batch.id,
      organisationId: org.id,
      major: 1,
      minor: 0,
      targetCapitalMinor: options.targetCapitalMinor ?? 98_000n,
      moqUnits: 1,
      maxUnits: options.maxUnits ?? 10_000,
      maxUnitsPerBuyer: options.maxUnitsPerBuyer ?? 50,
      opensAt: new Date(now - day),
      cutoffAt: new Date(now + 7 * day),
      estProductionStartAt: new Date(now + 8 * day),
      estDispatchFrom: new Date(now + 17 * day),
      estDispatchBy: new Date(now + 27 * day),
      dispatchDeadlineAt: new Date(now + 52 * day),
      refundPolicyCode: 'STANDARD',
      returnPolicyCode: 'STANDARD',
      advanceBps,
      dispatchBps: options.dispatchBps ?? 10_000 - advanceBps - holdbackBps,
      holdbackBps,
      maxPreorderTotalMinor: options.maxPreorderTotalMinor === undefined ? (advanceBps > 0 ? 1_000_000n : null) : options.maxPreorderTotalMinor,
      platformFeeBookId: book.id,
      platformFeeBookVersion: 1,
      commissionBps: 600,
      buyerTermsDocVersion: '2026-12',
    },
    select: { id: true },
  });
  const tier = await prisma.batchTier.create({
    data: { termsVersionId: terms.id, batchId: batch.id, organisationId: org.id, variantId: variant.id, code: 'P10', label: '10-pack', unitsPerItem: 10, priceMinor: options.priceMinor ?? 49_000n, mrpMinor: 60_000n, maxQtyPerBuyer: 5 },
    select: { id: true },
  });
  await prisma.batchDeliveryZone.create({
    data: { termsVersionId: terms.id, batchId: batch.id, organisationId: org.id, code: 'KA', label: 'Karnataka', rule: { states: ['KA'] }, deliveryFeeMinor: options.deliveryFeeMinor ?? 0n, estTransitDays: 3 },
  });
  await prisma.batchTermsVersion.update({ where: { id: terms.id }, data: { status: 'PUBLISHED', publishedAt: new Date(), checksumSha256: sha256Hex(terms.id) } });
  await prisma.batch.update({ where: { id: batch.id }, data: { currentTermsVersionId: terms.id, publishedAt: new Date() } });
  const account = await prisma.payoutAccount.create({
    data: { organisationId: org.id, accountHolderName: `Maker ${s} Private Limited`, accountNumberEnc: new Uint8Array(randomBytes(40)), accountLast4: '9012', ifsc: 'HDFC0001234', status: 'VERIFIED', isPrimary: true, verifiedAt: new Date(), createdById: owner.id },
    select: { id: true },
  });
  const linkedAccountRef = `acc_mock_${s}`;
  await prisma.providerLinkedAccount.create({
    data: { organisationId: org.id, provider: 'mock', providerAccountId: linkedAccountRef, status: options.linkedAccountStatus ?? 'ACTIVATED', payoutAccountId: account.id, activatedAt: new Date() },
  });
  return { organisationId: org.id, ownerId: owner.id, batchId: batch.id, termsVersionId: terms.id, tierId: tier.id, tierPriceMinor: options.priceMinor ?? 49_000n, linkedAccountRef, payoutAccountId: account.id };
}

export async function createBuyer(name = 'Asha Kulkarni'): Promise<{ id: string; addressId: string }> {
  const user = await createUser(name);
  const address = await db().address.create({
    data: { userId: user.id, name, phoneE164: user.phoneE164, line1: `${Math.floor(Math.random() * 900) + 100} MG Road`, city: 'Bengaluru', stateCode: 'KA', pincode: '560001', normalisedHash: sha256Hex(randomUUID()) },
    select: { id: true },
  });
  return { id: user.id, addressId: address.id };
}

/** Closes the batch "now" by moving its scheduled close into the past (terms are immutable). */
export async function closeBatchAt(batchId: string, minutesAgo: number): Promise<void> {
  await db().batch.update({ where: { id: batchId }, data: { scheduledCloseAt: new Date(Date.now() - minutesAgo * 60_000) } });
}

/** I-2 per batch on the live ledger. */
export async function ledgerOf(batchId: string): Promise<Record<string, bigint>> {
  const rows = await db().ledgerEntry.groupBy({ by: ['account'], where: { batchId }, _sum: { amountMinor: true } });
  return Object.fromEntries(rows.map((r) => [r.account, r._sum.amountMinor ?? 0n]));
}

export async function expectIdentity(batchId: string): Promise<Record<string, bigint>> {
  const b = await ledgerOf(batchId);
  const pc = b.PROVIDER_CLEARING ?? 0n;
  const owed = (b.BUYER_LIABILITY ?? 0n) + (b.SELLER_ON_HOLD ?? 0n) + (b.SELLER_PAYABLE ?? 0n);
  if (pc !== -owed) throw new Error(`I-2 violated for ${batchId}: PC=${pc} owed=${owed} ${JSON.stringify(b, (_k, v: unknown) => (typeof v === 'bigint' ? v.toString() : v))}`);
  return b;
}

/** Delivers mock webhooks through the real inbox and processes each stored event (as the worker would). */
export async function deliver(w: TestWorld, deliveries: Array<{ rawBody: Buffer; headers: Record<string, string> }>): Promise<Array<{ status: string; outcome: string | null }>> {
  const { receiveWebhook, processPaymentEvent } = await import('../../src/index.js');
  const out: Array<{ status: string; outcome: string | null }> = [];
  for (const d of deliveries) {
    const intake = await receiveWebhook(w.ctx, { provider: 'mock', rawBody: d.rawBody, headers: d.headers });
    const outcome = intake.status === 'ACCEPTED' && intake.paymentEventId ? await processPaymentEvent(w.ctx, intake.paymentEventId) : null;
    out.push({ status: intake.status, outcome });
  }
  return out;
}

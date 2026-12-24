import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DB_ERROR_CODES, postgresErrorCode } from '../../src/errors.js';
import { createWorld, preorderData, randomId, termsData, type World } from './fixtures.js';

const prisma = new PrismaClient();
let world: World;

async function expectDbError(promise: Promise<unknown>, code: string): Promise<void> {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error, `expected database error ${code}`).not.toBeNull();
  expect(postgresErrorCode(error), String((error as Error).message)).toBe(code);
}

beforeAll(async () => {
  world = await createWorld(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('staff approval requests (maker-checker)', () => {
  const base = () => ({
    kind: 'PLATFORM_ROLE_GRANT' as const,
    targetUserId: randomId(),
    payload: { role: 'SUPER_ADMIN' },
    reason: 'Grant for on-call rotation',
    requestedById: randomId(),
    expiresAt: new Date(Date.now() + 86_400_000),
  });

  it('rejects a decision by the requester', async () => {
    const data = base();
    const request = await prisma.staffApprovalRequest.create({ data });
    await expectDbError(
      prisma.staffApprovalRequest.update({
        where: { id: request.id },
        data: { status: 'APPROVED', decidedById: data.requestedById, decidedAt: new Date() },
      }),
      DB_ERROR_CODES.CHECK_VIOLATION,
    );
    await prisma.staffApprovalRequest.update({
      where: { id: request.id },
      data: { status: 'APPROVED', decidedById: randomId(), decidedAt: new Date() },
    });
  });

  it('allows only one pending request per kind and target', async () => {
    const data = base();
    await prisma.staffApprovalRequest.create({ data });
    await expectDbError(prisma.staffApprovalRequest.create({ data: { ...data, requestedById: randomId() } }), DB_ERROR_CODES.UNIQUE_VIOLATION);
  });

  it('keeps status and decision timestamp consistent', async () => {
    await expectDbError(
      prisma.staffApprovalRequest.create({ data: { ...base(), status: 'REJECTED' } }),
      DB_ERROR_CODES.CHECK_VIOLATION,
    );
  });
});

describe('security baseline (Plan 01 §11.1)', () => {
  it('enables RLS on every public table and defines no policies', async () => {
    const tables = await prisma.$queryRaw<Array<{ tablename: string; rowsecurity: boolean }>>`
      SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public'`;
    expect(tables.length).toBeGreaterThan(60);
    expect(tables.filter((table) => !table.rowsecurity).map((table) => table.tablename)).toEqual([]);
    const policies = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT count(*) AS count FROM pg_policies WHERE schemaname = 'public'`;
    expect(Number(policies[0]?.count)).toBe(0);
  });

  it('has no foreign keys into the auth schema', async () => {
    const fks = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT count(*) AS count FROM pg_constraint c JOIN pg_class t ON t.oid = c.confrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace WHERE c.contype = 'f' AND n.nspname = 'auth'`;
    expect(Number(fks[0]?.count)).toBe(0);
  });

  it('creates the partial unique indexes Prisma cannot model', async () => {
    const rows = await prisma.$queryRaw<Array<{ indexname: string }>>`
      SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexdef LIKE '%WHERE%'`;
    expect(rows.map((row) => row.indexname).sort()).toEqual(
      [
        'addresses_one_default_key',
        'batch_interests_batch_contact_key',
        'batch_interests_batch_user_key',
        'batch_interests_product_contact_key',
        'batch_terms_versions_one_draft_key',
        'batch_terms_versions_one_published_key',
        'invitations_pending_key',
        'payout_accounts_one_primary_key',
        'payouts_one_active_per_type_key',
        'platform_role_assignments_active_key',
        'staff_approval_requests_one_pending_key',
      ].sort(),
    );
  });

  it('schema.prisma and the migrated database do not drift', () => {
    const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
    const cli = createRequire(import.meta.url).resolve('prisma/build/index.js');
    const diff = execFileSync(
      process.execPath,
      [cli, 'migrate', 'diff', '--from-url', process.env.DATABASE_URL ?? '', '--to-schema-datamodel', join(packageRoot, 'prisma/schema.prisma'), '--script'],
      { cwd: packageRoot, encoding: 'utf8', env: { ...process.env, PRISMA_HIDE_UPDATE_MESSAGE: '1' } },
    );
    expect(diff.trim()).toBe('-- This is an empty migration.');
  });
});

describe('batch terms immutability (I-8)', () => {
  it('rejects edits to a PUBLISHED version but allows PUBLISHED → SUPERSEDED', async () => {
    const extra = await createWorld(prisma);
    await expectDbError(
      prisma.batchTermsVersion.update({ where: { id: extra.termsVersionId }, data: { targetCapitalMinor: 1n } }),
      DB_ERROR_CODES.IMMUTABLE_ROW,
    );
    await expectDbError(prisma.batchTermsVersion.delete({ where: { id: extra.termsVersionId } }), DB_ERROR_CODES.IMMUTABLE_ROW);
    await prisma.batchTermsVersion.update({
      where: { id: extra.termsVersionId },
      data: { status: 'SUPERSEDED', supersededAt: new Date() },
    });
    await expectDbError(
      prisma.batchTermsVersion.update({ where: { id: extra.termsVersionId }, data: { status: 'PUBLISHED' } }),
      DB_ERROR_CODES.IMMUTABLE_ROW,
    );
  });

  it('freezes tiers and zones of a non-DRAFT version', async () => {
    await expectDbError(
      prisma.batchTier.update({ where: { id: world.tierId }, data: { priceMinor: 1_000n } }),
      DB_ERROR_CODES.TERMS_CHILD_FROZEN,
    );
    await expectDbError(
      prisma.batchDeliveryZone.create({
        data: {
          termsVersionId: world.termsVersionId,
          batchId: world.batchId,
          organisationId: world.organisationId,
          code: 'MH',
          label: 'Maharashtra',
          rule: { states: ['MH'] },
          deliveryFeeMinor: 4_000n,
          estTransitDays: 5,
        },
      }),
      DB_ERROR_CODES.TERMS_CHILD_FROZEN,
    );
  });

  it('allows one PUBLISHED version per batch and requires a checksum to publish', async () => {
    const second = await prisma.batchTermsVersion.create({ data: termsData(world, { minor: 1 }) });
    await expectDbError(
      prisma.batchTermsVersion.update({ where: { id: second.id }, data: { status: 'PUBLISHED', publishedAt: new Date() } }),
      DB_ERROR_CODES.CHECK_VIOLATION,
    );
    await expectDbError(
      prisma.batchTermsVersion.update({
        where: { id: second.id },
        data: { status: 'PUBLISHED', publishedAt: new Date(), checksumSha256: 'a'.repeat(64) },
      }),
      DB_ERROR_CODES.UNIQUE_VIOLATION,
    );
    await prisma.batchTermsVersion.delete({ where: { id: second.id } });
  });

  it('enforces release policy Σ = 10000 bps, date order and tier price ≤ MRP', async () => {
    await expectDbError(
      prisma.batchTermsVersion.create({ data: termsData(world, { minor: 2, dispatchBps: 8000 }) }),
      DB_ERROR_CODES.CHECK_VIOLATION,
    );
    await expectDbError(
      prisma.batchTermsVersion.create({ data: termsData(world, { minor: 3, cutoffAt: new Date('2026-12-01T00:00:00Z') }) }),
      DB_ERROR_CODES.CHECK_VIOLATION,
    );
    const draft = await prisma.batchTermsVersion.create({ data: termsData(world, { minor: 4 }) });
    await expectDbError(
      prisma.batchTier.create({
        data: {
          termsVersionId: draft.id,
          batchId: world.batchId,
          organisationId: world.organisationId,
          variantId: world.variantId,
          code: 'OVER_MRP',
          label: 'Over MRP',
          unitsPerItem: 1,
          priceMinor: 6_000n,
          mrpMinor: 5_500n,
          maxQtyPerBuyer: 1,
        },
      }),
      DB_ERROR_CODES.CHECK_VIOLATION,
    );
    await prisma.batchTermsVersion.delete({ where: { id: draft.id } });
  });

  it('keeps children inside the same tenant (composite foreign keys)', async () => {
    const other = await createWorld(prisma);
    await expectDbError(
      prisma.preorder.create({ data: preorderData(world, { organisationId: other.organisationId }) }),
      DB_ERROR_CODES.FOREIGN_KEY_VIOLATION,
    );
  });
});

describe('pre-order totals (I-9) and capacity (I-4)', () => {
  it('accepts a consistent pre-order', async () => {
    const created = await prisma.preorder.create({ data: preorderData(world) });
    expect(created.totalMinor).toBe(49_000n);
  });

  it('rejects total ≠ subtotal + delivery (CHECK)', async () => {
    await expectDbError(prisma.preorder.create({ data: preorderData(world, { totalMinor: 50_000n }) }), DB_ERROR_CODES.CHECK_VIOLATION);
  });

  it('rejects line total ≠ quantity × unit price (CHECK)', async () => {
    const data = preorderData(world);
    await expectDbError(
      prisma.preorder.create({
        data: {
          ...data,
          items: {
            create: [
              {
                tierId: world.tierId,
                variantId: world.variantId,
                quantity: 2,
                unitsPerItem: 10,
                unitPriceMinor: 49_000n,
                lineTotalMinor: 49_000n,
                hsnCode: '19059090',
                gstRateBps: 500,
              },
            ],
          },
        },
      }),
      DB_ERROR_CODES.CHECK_VIOLATION,
    );
  });

  it('rejects a subtotal that does not match its items at commit (deferred trigger)', async () => {
    await expectDbError(
      prisma.preorder.create({ data: preorderData(world, { itemsSubtotalMinor: 98_000n, totalMinor: 98_000n }) }),
      DB_ERROR_CODES.PREORDER_TOTALS_MISMATCH,
    );
    await expectDbError(
      prisma.preorder.create({ data: { ...preorderData(world), items: undefined } as never }),
      DB_ERROR_CODES.PREORDER_TOTALS_MISMATCH,
    );
  });

  it('refunded ≤ paid', async () => {
    await expectDbError(
      prisma.preorder.create({ data: preorderData(world, { paidMinor: 49_000n, refundedMinor: 49_001n }) }),
      DB_ERROR_CODES.CHECK_VIOLATION,
    );
  });

  it('committed + reserved units never exceed maxUnits', async () => {
    await expectDbError(
      prisma.batch.update({ where: { id: world.batchId }, data: { committedUnits: 150, reservedUnits: 51 } }),
      DB_ERROR_CODES.CHECK_VIOLATION,
    );
    const updated = await prisma.$executeRaw`
      UPDATE batches SET reserved_units = reserved_units + 10
       WHERE id = ${world.batchId}::uuid AND committed_units + reserved_units + 10 <= max_units`;
    expect(updated).toBe(1);
  });
});

describe('money (I-1, I-5, I-6)', () => {
  it('accepts a balanced journal and rejects an unbalanced one at commit', async () => {
    const referenceId = randomId();
    await prisma.ledgerJournal.create({
      data: {
        type: 'PAYMENT_CAPTURED',
        referenceType: 'PAYMENT',
        referenceId,
        idempotencyKey: `balanced:${referenceId}`,
        occurredAt: new Date(),
        entries: {
          create: [
            { account: 'PROVIDER_CLEARING', amountMinor: 49_000n },
            { account: 'BUYER_LIABILITY', amountMinor: -49_000n },
          ],
        },
      },
    });
    await expectDbError(
      prisma.ledgerJournal.create({
        data: {
          type: 'PAYMENT_CAPTURED',
          referenceType: 'PAYMENT',
          referenceId,
          idempotencyKey: `unbalanced:${referenceId}`,
          occurredAt: new Date(),
          entries: {
            create: [
              { account: 'PROVIDER_CLEARING', amountMinor: 49_000n },
              { account: 'BUYER_LIABILITY', amountMinor: -48_999n },
            ],
          },
        },
      }),
      DB_ERROR_CODES.LEDGER_UNBALANCED,
    );
    await expectDbError(
      prisma.ledgerJournal.create({
        data: { type: 'ADJUSTMENT', referenceType: 'TEST', referenceId, idempotencyKey: `empty:${referenceId}`, occurredAt: new Date() },
      }),
      DB_ERROR_CODES.LEDGER_UNBALANCED,
    );
  });

  it('ledger rows are append-only', async () => {
    const journal = await prisma.ledgerJournal.findFirstOrThrow({ include: { entries: true } });
    await expectDbError(
      prisma.ledgerEntry.update({ where: { id: journal.entries[0]!.id }, data: { amountMinor: 1n } }),
      DB_ERROR_CODES.IMMUTABLE_ROW,
    );
    await expectDbError(prisma.ledgerJournal.delete({ where: { id: journal.id } }), DB_ERROR_CODES.IMMUTABLE_ROW);
  });

  it('refunds can never exceed the payment', async () => {
    const preorder = await prisma.preorder.create({ data: preorderData(world, { paidMinor: 49_000n }) });
    const payment = await prisma.payment.create({
      data: {
        purpose: 'PREORDER',
        organisationId: world.organisationId,
        preorderId: preorder.id,
        provider: 'mock',
        providerOrderId: `order_${preorder.id}`,
        amountMinor: 49_000n,
        status: 'CAPTURED',
        idempotencyKey: `pay:${preorder.id}`,
      },
    });
    const refund = (amountMinor: bigint, key: string) =>
      prisma.refund.create({
        data: {
          paymentId: payment.id,
          preorderId: preorder.id,
          batchId: world.batchId,
          organisationId: world.organisationId,
          amountMinor,
          reason: 'BATCH_FAILED',
          initiatedBy: 'SYSTEM',
          idempotencyKey: `${key}:${payment.id}`,
        },
      });
    await refund(30_000n, 'r1');
    await expectDbError(refund(20_000n, 'r2'), DB_ERROR_CODES.REFUNDS_EXCEED_PAYMENT);
    await refund(19_000n, 'r3');
  });

  it('payout approver must differ from requester and Σ formula holds', async () => {
    const base = {
      organisationId: world.organisationId,
      batchId: world.batchId,
      type: 'DISPATCH_RELEASE' as const,
      grossMinor: 100_000n,
      commissionMinor: 6_000n,
      gstOnCommissionMinor: 1_080n,
      netMinor: 92_920n,
    };
    await expectDbError(
      prisma.payout.create({
        data: { ...base, requestedById: world.userId, approvedById: world.userId, idempotencyKey: `p1:${randomId()}` },
      }),
      DB_ERROR_CODES.CHECK_VIOLATION,
    );
    await expectDbError(
      prisma.payout.create({ data: { ...base, netMinor: 92_921n, idempotencyKey: `p2:${randomId()}` } }),
      DB_ERROR_CODES.CHECK_VIOLATION,
    );
    await prisma.payout.create({
      data: { ...base, requestedById: world.userId, approvedById: randomId(), status: 'APPROVED', idempotencyKey: `p3:${randomId()}` },
    });
    await expectDbError(
      prisma.payout.create({ data: { ...base, idempotencyKey: `p4:${randomId()}` } }),
      DB_ERROR_CODES.UNIQUE_VIOLATION,
    );
  });

  it('rejects negative money and out-of-range basis points', async () => {
    await expectDbError(
      prisma.sellerFeeCredit.create({
        data: { organisationId: world.organisationId, source: 'FOUNDING_10', gmvCapMinor: -1n },
      }),
      DB_ERROR_CODES.CHECK_VIOLATION,
    );
    await expectDbError(
      prisma.sellerFeeCredit.create({
        data: { organisationId: world.organisationId, source: 'FOUNDING_10', gmvCapMinor: 100n, commissionBpsOverride: 10_001 },
      }),
      DB_ERROR_CODES.CHECK_VIOLATION,
    );
  });
});

describe('identity tables', () => {
  it('consent records are append-only but erasable', async () => {
    const consent = await prisma.consentRecord.create({
      data: {
        userId: world.userId,
        subjectType: 'USER',
        subjectId: world.userId,
        purpose: 'terms_of_service',
        action: 'GRANTED',
        noticeVersion: 'tos-test',
        surface: 'test',
      },
    });
    await expectDbError(
      prisma.consentRecord.update({ where: { id: consent.id }, data: { action: 'WITHDRAWN' } }),
      DB_ERROR_CODES.IMMUTABLE_ROW,
    );
    await prisma.consentRecord.delete({ where: { id: consent.id } });
  });

  it('audit logs cannot be edited or deleted', async () => {
    const entry = await prisma.auditLog.create({
      data: { action: 'test.audit', resourceType: 'Test', resourceId: 'x', requestId: 'req_test' },
    });
    await expectDbError(prisma.auditLog.update({ where: { id: entry.id }, data: { action: 'x' } }), DB_ERROR_CODES.IMMUTABLE_ROW);
    await expectDbError(prisma.auditLog.delete({ where: { id: entry.id } }), DB_ERROR_CODES.IMMUTABLE_ROW);
  });

  it('invitations: never OWNER, one pending per org × email', async () => {
    const invitation = (role: 'OWNER' | 'MANAGER', email = `m-${randomId()}@example.com`) =>
      prisma.invitation.create({
        data: {
          organisationId: world.organisationId,
          emailNormalized: email,
          role,
          tokenHash: randomId(),
          invitedById: world.userId,
          expiresAt: new Date(Date.now() + 86_400_000),
        },
      });
    await expectDbError(invitation('OWNER'), DB_ERROR_CODES.CHECK_VIOLATION);
    const email = `dup-${randomId()}@example.com`;
    await invitation('MANAGER', email);
    await expectDbError(invitation('MANAGER', email), DB_ERROR_CODES.UNIQUE_VIOLATION);
    await expectDbError(invitation('MANAGER', 'Upper@Example.com'), DB_ERROR_CODES.CHECK_VIOLATION);
  });

  it('one active platform role assignment per user × role', async () => {
    const userId = randomId();
    await prisma.user.create({ data: { id: userId, authSubjectId: userId } });
    await prisma.platformRoleAssignment.create({ data: { userId, role: 'SUPPORT', grantedById: world.userId } });
    await expectDbError(
      prisma.platformRoleAssignment.create({ data: { userId, role: 'SUPPORT', grantedById: world.userId } }),
      DB_ERROR_CODES.UNIQUE_VIOLATION,
    );
    await prisma.platformRoleAssignment.updateMany({ where: { userId }, data: { revokedAt: new Date() } });
    await prisma.platformRoleAssignment.create({ data: { userId, role: 'SUPPORT', grantedById: world.userId } });
  });

  it('validates phone and pincode formats', async () => {
    const userId = randomId();
    await expectDbError(
      prisma.user.create({ data: { id: userId, authSubjectId: userId, phoneE164: '9876543210' } }),
      DB_ERROR_CODES.CHECK_VIOLATION,
    );
    await expectDbError(
      prisma.pincodeDirectory.create({ data: { pincode: '012345', district: 'X', stateCode: 'KA' } }),
      DB_ERROR_CODES.CHECK_VIOLATION,
    );
  });
});

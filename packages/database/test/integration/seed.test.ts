import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PrismaClient } from '@prisma/client';
import { afterAll, describe, expect, it } from 'vitest';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const prisma = new PrismaClient();

function runSeed(): string {
  return execFileSync(process.execPath, ['--import', 'tsx', 'prisma/seed.ts'], {
    cwd: packageRoot,
    encoding: 'utf8',
    env: { ...process.env, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
  });
}

afterAll(async () => {
  await prisma.$disconnect();
});

describe('demo seed', () => {
  it('is coherent and idempotent', async () => {
    expect(runSeed()).toContain('Seeded:');
    expect(runSeed()).toContain('Seeded:');

    const batch = await prisma.batch.findUniqueOrThrow({
      where: { id: '40000000-0000-4000-8000-000000000001' },
      include: { currentTerms: { include: { tiers: true, zones: true } }, preorders: true },
    });
    expect(batch.status).toBe('LIVE');
    expect(batch.currentTerms?.status).toBe('PUBLISHED');
    expect(batch.currentTerms?.targetCapitalMinor).toBe(24_500_000n);
    expect(batch.currentTerms?.tiers.map((tier) => tier.priceMinor).sort((a, b) => Number(a - b))).toEqual([
      4_900n,
      49_000n,
      94_000n,
      225_000n,
    ]);
    expect(batch.currentTerms?.zones.map((zone) => zone.code).sort()).toEqual(['KA', 'MH', 'ROI']);
    expect(batch.preorders).toHaveLength(2);
    // I-3: committed capital = Σ items subtotal of counting pre-orders (delivery excluded).
    const subtotal = batch.preorders.reduce((sum, preorder) => sum + preorder.itemsSubtotalMinor, 0n);
    expect(batch.committedCapitalMinor).toBe(subtotal);
    expect(batch.committedCapitalMinor).toBe(143_000n);
    expect(batch.committedUnits).toBe(30);

    const balances = await prisma.$queryRaw<Array<{ account: string; balance: bigint }>>`
      SELECT account::text, sum(amount_minor)::bigint AS balance FROM ledger_entries
       WHERE batch_id = ${batch.id}::uuid GROUP BY account ORDER BY account`;
    expect(balances).toEqual([
      { account: 'BUYER_LIABILITY', balance: -147_000n },
      { account: 'PROVIDER_CLEARING', balance: 147_000n },
    ]);

    const seller = await prisma.sellerProfile.findUniqueOrThrow({ where: { organisationId: batch.organisationId } });
    expect(seller.verificationStatus).toBe('VERIFIED');
    expect(seller.tier).toBe('ESTABLISHED');
  });
});

import { Injectable } from '@nestjs/common';
import { type AttributionChannel, attributionChannelSchema } from '@hunchlabs/contracts';
import { COUNTING_PREORDER_STATUSES } from '@hunchlabs/domain';

import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import {
  type BatchProgressFacts,
  type BatchProgressReader,
  type BatchProgressTotals,
  emptyBatchProgressTotals,
} from './batch-progress.port';

const COUNTING = [...COUNTING_PREORDER_STATUSES] as string[];

const toBig = (value: bigint | number | null | undefined): bigint =>
  value === null || value === undefined ? 0n : typeof value === 'bigint' ? value : BigInt(value);
const toNum = (value: bigint | number | null | undefined): number => Number(toBig(value));

/**
 * Default progress reader: committed numbers are recomputed from the pre-order rows (the I-3
 * definition: counting statuses, risk CLEAR), capacity holds come from the batch counters.
 * Replaced at runtime by the money module's ledger-backed reader via the registry.
 */
@Injectable()
export class PrismaBatchProgressReader implements BatchProgressReader {
  constructor(private readonly prisma: PrismaService) {}

  async readTotals(batchIds: readonly string[]): Promise<ReadonlyMap<string, BatchProgressTotals>> {
    const ids = [...new Set(batchIds)];
    const result = new Map<string, BatchProgressTotals>();
    if (ids.length === 0) return result;
    for (const id of ids) result.set(id, emptyBatchProgressTotals(id));

    const [counters, rows] = await Promise.all([
      this.prisma.batch.findMany({
        where: { id: { in: ids } },
        select: { id: true, reservedUnits: true, reservedCapitalMinor: true },
      }),
      this.prisma.$queryRaw<Array<{ batch_id: string; capital: bigint | null; units: bigint | null; preorders: bigint; buyers: bigint }>>`
        SELECT p.batch_id::text AS batch_id,
               SUM(p.items_subtotal_minor) AS capital,
               SUM(p.units)::bigint AS units,
               COUNT(*) AS preorders,
               COUNT(DISTINCT p.buyer_user_id) AS buyers
          FROM preorders p
         WHERE p.batch_id = ANY(${ids}::uuid[])
           AND p.status::text = ANY(${COUNTING}::text[])
           AND p.risk_status::text = 'CLEAR'
         GROUP BY p.batch_id`,
    ]);

    for (const counter of counters) {
      const totals = result.get(counter.id)!;
      totals.reservedUnits = counter.reservedUnits;
      totals.reservedCapitalMinor = counter.reservedCapitalMinor;
    }
    for (const row of rows) {
      const totals = result.get(row.batch_id);
      if (!totals) continue;
      totals.committedCapitalMinor = toBig(row.capital);
      totals.committedUnits = toNum(row.units);
      totals.confirmedPreorderCount = toNum(row.preorders);
      totals.buyerCount = toNum(row.buyers);
    }
    return result;
  }

  async readProgress(batchId: string): Promise<BatchProgressFacts> {
    const [totalsMap, held, tiers, zones, channels] = await Promise.all([
      this.readTotals([batchId]),
      this.prisma.$queryRaw<Array<{ held: bigint }>>`
        SELECT COUNT(*) AS held FROM preorders p
         WHERE p.batch_id = ${batchId}::uuid
           AND p.status::text = ANY(${COUNTING}::text[])
           AND p.risk_status::text = 'HELD'`,
      this.prisma.$queryRaw<Array<{ tier_id: string; code: string; items: bigint | null; units: bigint | null; capital: bigint | null }>>`
        SELECT i.tier_id::text AS tier_id, t.code AS code,
               SUM(i.quantity)::bigint AS items,
               SUM(i.quantity * i.units_per_item)::bigint AS units,
               SUM(i.line_total_minor) AS capital
          FROM preorder_items i
          JOIN preorders p ON p.id = i.preorder_id
          JOIN batch_tiers t ON t.id = i.tier_id
         WHERE p.batch_id = ${batchId}::uuid
           AND p.status::text = ANY(${COUNTING}::text[])
           AND p.risk_status::text = 'CLEAR'
         GROUP BY i.tier_id, t.code
         ORDER BY t.code`,
      this.prisma.$queryRaw<Array<{ zone_code: string; preorders: bigint; units: bigint | null }>>`
        SELECT p.delivery_zone_code AS zone_code, COUNT(*) AS preorders, SUM(p.units)::bigint AS units
          FROM preorders p
         WHERE p.batch_id = ${batchId}::uuid
           AND p.status::text = ANY(${COUNTING}::text[])
           AND p.risk_status::text = 'CLEAR'
         GROUP BY p.delivery_zone_code
         ORDER BY p.delivery_zone_code`,
      this.prisma.$queryRaw<Array<{ channel: string | null; preorders: bigint; capital: bigint | null }>>`
        SELECT p.attribution->>'channel' AS channel, COUNT(*) AS preorders, SUM(p.items_subtotal_minor) AS capital
          FROM preorders p
         WHERE p.batch_id = ${batchId}::uuid
           AND p.status::text = ANY(${COUNTING}::text[])
           AND p.risk_status::text = 'CLEAR'
         GROUP BY p.attribution->>'channel'`,
    ]);

    const byChannel = new Map<AttributionChannel | null, { preorders: number; capitalMinor: bigint }>();
    for (const row of channels) {
      const parsed = attributionChannelSchema.safeParse(row.channel);
      const channel = parsed.success ? parsed.data : null;
      const entry = byChannel.get(channel) ?? { preorders: 0, capitalMinor: 0n };
      entry.preorders += toNum(row.preorders);
      entry.capitalMinor += toBig(row.capital);
      byChannel.set(channel, entry);
    }

    return {
      ...(totalsMap.get(batchId) ?? emptyBatchProgressTotals(batchId)),
      heldPreorderCount: toNum(held[0]?.held),
      byTier: tiers.map((row) => ({
        tierId: row.tier_id,
        code: row.code,
        items: toNum(row.items),
        units: toNum(row.units),
        capitalMinor: toBig(row.capital),
      })),
      byZone: zones.map((row) => ({ zoneCode: row.zone_code, preorders: toNum(row.preorders), units: toNum(row.units) })),
      byChannel: [...byChannel.entries()].map(([channel, entry]) => ({ channel, ...entry })),
      asOf: new Date(),
    };
  }
}

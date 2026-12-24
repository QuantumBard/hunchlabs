import { type AttributionChannel, attributionChannelSchema } from '@hunchlabs/contracts';

import type { MoneyDb } from '../db.js';
import { COUNTING_STATUSES } from '../shared.js';

/** Structurally identical to the catalog port (`apps/api/.../batch-progress.port.ts`). */
export interface MoneyBatchProgressTotals {
  batchId: string;
  committedCapitalMinor: bigint;
  committedUnits: number;
  reservedUnits: number;
  reservedCapitalMinor: bigint;
  confirmedPreorderCount: number;
  buyerCount: number;
}

export interface MoneyBatchProgressFacts extends MoneyBatchProgressTotals {
  heldPreorderCount: number;
  byTier: ReadonlyArray<{ tierId: string; code: string; items: number; units: number; capitalMinor: bigint }>;
  byZone: ReadonlyArray<{ zoneCode: string; preorders: number; units: number }>;
  byChannel: ReadonlyArray<{ channel: AttributionChannel | null; preorders: number; capitalMinor: bigint }>;
  asOf: Date;
}

const COUNTING = [...COUNTING_STATUSES] as string[];
const big = (v: bigint | number | null | undefined): bigint => (v === null || v === undefined ? 0n : BigInt(v));
const num = (v: bigint | number | null | undefined): number => Number(big(v));

/**
 * Money's progress reader (registered over catalog's default). Committed capital and units are
 * the batch counters maintained in the same transaction as each confirmation, refund and risk
 * decision (I-3), so the public bar never disagrees with the close evaluation. Buyers who are
 * members of the selling organisation are never counted (§8.2 self-purchase), and HELD / VOIDED
 * pre-orders are outside the counters by construction.
 */
export class MoneyBatchProgressReader {
  constructor(private readonly db: MoneyDb, private readonly now: () => Date = () => new Date()) {}

  async readTotals(batchIds: readonly string[]): Promise<ReadonlyMap<string, MoneyBatchProgressTotals>> {
    const ids = [...new Set(batchIds)];
    const out = new Map<string, MoneyBatchProgressTotals>();
    if (ids.length === 0) return out;
    const [batches, buyers] = await Promise.all([
      this.db.batch.findMany({
        where: { id: { in: ids } },
        select: { id: true, organisationId: true, committedCapitalMinor: true, committedUnits: true, reservedUnits: true, reservedCapitalMinor: true, confirmedPreorderCount: true },
      }),
      this.db.$queryRaw<Array<{ batch_id: string; buyers: bigint; member_capital: bigint | null; member_units: bigint | null; member_preorders: bigint }>>`
        SELECT p.batch_id::text AS batch_id,
               COUNT(DISTINCT p.buyer_user_id) FILTER (WHERE m.id IS NULL) AS buyers,
               SUM(p.items_subtotal_minor) FILTER (WHERE m.id IS NOT NULL) AS member_capital,
               SUM(p.units) FILTER (WHERE m.id IS NOT NULL)::bigint AS member_units,
               COUNT(*) FILTER (WHERE m.id IS NOT NULL) AS member_preorders
          FROM public.preorders p
          LEFT JOIN public.memberships m
            ON m.organisation_id = p.organisation_id AND m.user_id = p.buyer_user_id AND m.status::text = 'ACTIVE'
         WHERE p.batch_id = ANY(${ids}::uuid[])
           AND p.status::text = ANY(${COUNTING}::text[])
           AND p.risk_status::text = 'CLEAR'
         GROUP BY p.batch_id`,
    ]);
    const extra = new Map(buyers.map((row) => [row.batch_id, row]));
    for (const id of ids) {
      out.set(id, { batchId: id, committedCapitalMinor: 0n, committedUnits: 0, reservedUnits: 0, reservedCapitalMinor: 0n, confirmedPreorderCount: 0, buyerCount: 0 });
    }
    for (const b of batches) {
      const row = extra.get(b.id);
      const memberCapital = big(row?.member_capital);
      const memberUnits = num(row?.member_units);
      const memberPreorders = num(row?.member_preorders);
      out.set(b.id, {
        batchId: b.id,
        committedCapitalMinor: b.committedCapitalMinor - memberCapital > 0n ? b.committedCapitalMinor - memberCapital : 0n,
        committedUnits: Math.max(0, b.committedUnits - memberUnits),
        reservedUnits: b.reservedUnits,
        reservedCapitalMinor: b.reservedCapitalMinor,
        confirmedPreorderCount: Math.max(0, b.confirmedPreorderCount - memberPreorders),
        buyerCount: num(row?.buyers),
      });
    }
    return out;
  }

  async readProgress(batchId: string): Promise<MoneyBatchProgressFacts> {
    const [totals, held, tiers, zones, channels] = await Promise.all([
      this.readTotals([batchId]),
      this.db.preorder.count({ where: { batchId, status: { in: COUNTING_STATUSES }, riskStatus: 'HELD' } }),
      this.db.$queryRaw<Array<{ tier_id: string; code: string; items: bigint | null; units: bigint | null; capital: bigint | null }>>`
        SELECT i.tier_id::text AS tier_id, t.code AS code, SUM(i.quantity)::bigint AS items,
               SUM(i.quantity * i.units_per_item)::bigint AS units, SUM(i.line_total_minor) AS capital
          FROM public.preorder_items i
          JOIN public.preorders p ON p.id = i.preorder_id
          JOIN public.batch_tiers t ON t.id = i.tier_id
         WHERE p.batch_id = ${batchId}::uuid AND p.status::text = ANY(${COUNTING}::text[]) AND p.risk_status::text = 'CLEAR'
         GROUP BY i.tier_id, t.code ORDER BY t.code`,
      this.db.$queryRaw<Array<{ zone_code: string; preorders: bigint; units: bigint | null }>>`
        SELECT p.delivery_zone_code AS zone_code, COUNT(*) AS preorders, SUM(p.units)::bigint AS units
          FROM public.preorders p
         WHERE p.batch_id = ${batchId}::uuid AND p.status::text = ANY(${COUNTING}::text[]) AND p.risk_status::text = 'CLEAR'
         GROUP BY p.delivery_zone_code ORDER BY p.delivery_zone_code`,
      this.db.$queryRaw<Array<{ channel: string | null; preorders: bigint; capital: bigint | null }>>`
        SELECT p.attribution->>'channel' AS channel, COUNT(*) AS preorders, SUM(p.items_subtotal_minor) AS capital
          FROM public.preorders p
         WHERE p.batch_id = ${batchId}::uuid AND p.status::text = ANY(${COUNTING}::text[]) AND p.risk_status::text = 'CLEAR'
         GROUP BY p.attribution->>'channel'`,
    ]);
    const byChannel = new Map<AttributionChannel | null, { preorders: number; capitalMinor: bigint }>();
    for (const row of channels) {
      const parsed = attributionChannelSchema.safeParse(row.channel);
      const channel = parsed.success ? parsed.data : null;
      const entry = byChannel.get(channel) ?? { preorders: 0, capitalMinor: 0n };
      entry.preorders += num(row.preorders);
      entry.capitalMinor += big(row.capital);
      byChannel.set(channel, entry);
    }
    const base = totals.get(batchId) ?? { batchId, committedCapitalMinor: 0n, committedUnits: 0, reservedUnits: 0, reservedCapitalMinor: 0n, confirmedPreorderCount: 0, buyerCount: 0 };
    return {
      ...base,
      heldPreorderCount: held,
      byTier: tiers.map((r) => ({ tierId: r.tier_id, code: r.code, items: num(r.items), units: num(r.units), capitalMinor: big(r.capital) })),
      byZone: zones.map((r) => ({ zoneCode: r.zone_code, preorders: num(r.preorders), units: num(r.units) })),
      byChannel: [...byChannel.entries()].map(([channel, entry]) => ({ channel, ...entry })),
      asOf: this.now(),
    };
  }
}

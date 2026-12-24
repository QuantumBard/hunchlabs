import type { $Enums, Prisma } from '@hunchlabs/database';
import { detectConcentration, detectLateSurge } from '@hunchlabs/domain';

import { audit, type MoneyActor } from '../audit.js';
import type { MoneyContext } from '../context.js';
import { inTx, lockRow, type MoneyTx } from '../db.js';
import { conflict, notFound } from '../errors.js';
import { refundPreorderInTx } from '../refunds/service.js';
import { COUNTING_STATUSES, commitPreorderToBatch, lockBatch, transitionPreorder, type BatchTerms, type BatchWithTerms } from '../shared.js';
import { isoOrNull } from '../util.js';
import { evaluatePreorderRisk, riskHolds, type RiskSignalDraft } from './rules.js';

const DAY_MS = 86_400_000;

/**
 * Gathers §8.2 facts for a pre-order at confirmation (inside the confirming transaction) and
 * records the signals that fire. Returns whether the pre-order must be HELD.
 */
export async function assessPreorderRisk(
  ctx: MoneyContext,
  tx: MoneyTx,
  input: { preorderId: string; batchId: string; organisationId: string; buyerUserId: string; addressHash: string | null; instrumentFingerprint: string | null; now: Date },
): Promise<{ held: boolean; signals: RiskSignalDraft[] }> {
  const memberIds = (
    await tx.membership.findMany({ where: { organisationId: input.organisationId, status: 'ACTIVE' }, select: { userId: true } })
  ).map((m) => m.userId);

  let instrumentAccountCount = 1;
  let instrumentUsedBySellerMember = false;
  if (input.instrumentFingerprint) {
    const users = await tx.payment.findMany({
      where: { instrumentFingerprint: input.instrumentFingerprint, status: { in: ['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED', 'DISPUTED'] }, preorderId: { not: null } },
      select: { preorder: { select: { buyerUserId: true } } },
    });
    const buyers = new Set(users.map((u) => u.preorder?.buyerUserId).filter((v): v is string => Boolean(v)));
    buyers.add(input.buyerUserId);
    instrumentAccountCount = buyers.size;
    instrumentUsedBySellerMember = memberIds.some((id) => buyers.has(id) && id !== input.buyerUserId) || memberIds.includes(input.buyerUserId);
  }

  let sharesDeviceWithSellerMember = false;
  let accountAgeDays: number | null = null;
  if (ctx.riskProfiles) {
    const buyer = await ctx.riskProfiles.get(input.buyerUserId);
    if (buyer) {
      accountAgeDays = buyer.accountAgeDays;
      const buyerDevices = new Set([...buyer.deviceIdHashes, ...buyer.distinctSessionIpHashes30d]);
      for (const memberId of memberIds.slice(0, 20)) {
        if (memberId === input.buyerUserId) continue;
        const member = await ctx.riskProfiles.get(memberId);
        if (!member) continue;
        if ([...member.deviceIdHashes].some((h) => buyerDevices.has(h)) || (buyer.phoneHash !== null && buyer.phoneHash === member.phoneHash)) {
          sharesDeviceWithSellerMember = true;
          break;
        }
      }
    }
  } else {
    const user = await tx.user.findUnique({ where: { id: input.buyerUserId }, select: { createdAt: true } });
    if (user) accountAgeDays = Math.floor((input.now.getTime() - user.createdAt.getTime()) / DAY_MS);
  }

  let addressBuyerCount = 1;
  if (input.addressHash) {
    const rows = await tx.preorder.findMany({
      where: { batchId: input.batchId, status: { in: COUNTING_STATUSES }, address: { normalisedHash: input.addressHash } },
      distinct: ['buyerUserId'],
      select: { buyerUserId: true },
    });
    const buyers = new Set(rows.map((r) => r.buyerUserId));
    buyers.add(input.buyerUserId);
    addressBuyerCount = buyers.size;
  }
  const buyerPreorders24h =
    (await tx.preorder.count({
      where: { buyerUserId: input.buyerUserId, confirmedAt: { gte: new Date(input.now.getTime() - DAY_MS) }, id: { not: input.preorderId } },
    })) + 1;

  const signals = evaluatePreorderRisk({
    instrumentAccountCount,
    instrumentUsedBySellerMember,
    sharesDeviceWithSellerMember,
    addressBuyerCount,
    accountAgeDays,
    buyerPreorders24h,
  });
  for (const signal of signals) {
    await tx.riskSignal.create({
      data: {
        subjectType: 'PREORDER',
        subjectId: input.preorderId,
        batchId: input.batchId,
        code: signal.code,
        score: signal.score,
        details: { ...signal.details, holds: signal.holds } as Prisma.InputJsonValue,
      },
    });
  }
  return { held: riskHolds(signals), signals };
}

/**
 * CONCENTRATION and LATE_SURGE are evaluated once the batch closes; an existing signal (open or
 * already reviewed) is never duplicated, so a dismissed review stays dismissed.
 */
export async function detectFundingSignals(tx: MoneyTx, batch: BatchWithTerms & { currentTerms: BatchTerms }, closeAt: Date): Promise<string[]> {
  const preorders = await tx.preorder.findMany({
    where: { batchId: batch.id, status: { in: COUNTING_STATUSES }, riskStatus: 'CLEAR' },
    select: { buyerUserId: true, itemsSubtotalMinor: true, confirmedAt: true, buyer: { select: { createdAt: true } } },
  });
  const created: string[] = [];
  const existing = new Set(
    (await tx.riskSignal.findMany({ where: { batchId: batch.id, subjectType: 'BATCH', code: { in: ['CONCENTRATION', 'LATE_SURGE'] } }, select: { code: true } })).map((s) => s.code),
  );
  if (preorders.length === 0) return created;
  if (!existing.has('CONCENTRATION')) {
    const result = detectConcentration(preorders.map((p) => ({ buyerId: p.buyerUserId, amountMinor: p.itemsSubtotalMinor })));
    if (result.triggered) {
      await tx.riskSignal.create({
        data: {
          subjectType: 'BATCH',
          subjectId: batch.id,
          batchId: batch.id,
          code: 'CONCENTRATION',
          score: 50,
          details: { topNShareBps: result.topNShareBps, topBuyerShareBps: result.topBuyerShareBps, buyers: new Set(preorders.map((p) => p.buyerUserId)).size },
        },
      });
      created.push('CONCENTRATION');
    }
  }
  if (!existing.has('LATE_SURGE')) {
    const result = detectLateSurge({
      cutoffAt: closeAt,
      contributions: preorders.map((p) => ({ amountMinor: p.itemsSubtotalMinor, confirmedAt: p.confirmedAt ?? closeAt, buyerAccountCreatedAt: p.buyer.createdAt })),
    });
    if (result.triggered) {
      await tx.riskSignal.create({
        data: {
          subjectType: 'BATCH',
          subjectId: batch.id,
          batchId: batch.id,
          code: 'LATE_SURGE',
          score: 50,
          details: { surgeShareBps: result.surgeShareBps, surgeCapitalMinor: Number(result.surgeCapitalMinor) },
        },
      });
      created.push('LATE_SURGE');
    }
  }
  return created;
}

export async function openBatchSignalCodes(tx: MoneyTx, batchId: string): Promise<string[]> {
  const rows = await tx.riskSignal.findMany({ where: { batchId, resolvedAt: null }, select: { code: true }, distinct: ['code'] });
  return rows.map((r) => r.code);
}

export interface RiskSignalView {
  id: string;
  code: $Enums.RiskSignalCode;
  batchId: string | null;
  preorderId: string | null;
  organisationId: string | null;
  score: number;
  details: Record<string, unknown>;
  resolvedAt: string | null;
  resolution: string | null;
  createdAt: string;
}

export async function listRiskSignals(
  ctx: MoneyContext,
  query: { open?: boolean; batchId?: string; limit: number; cursor?: string },
): Promise<{ items: RiskSignalView[]; nextCursor: string | null }> {
  const rows = await ctx.db.riskSignal.findMany({
    where: { ...(query.open === false ? {} : { resolvedAt: null }), ...(query.batchId ? { batchId: query.batchId } : {}) },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });
  const page = rows.slice(0, query.limit);
  const batchIds = [...new Set(page.map((r) => r.batchId).filter((v): v is string => Boolean(v)))];
  const orgs = new Map((await ctx.db.batch.findMany({ where: { id: { in: batchIds } }, select: { id: true, organisationId: true } })).map((b) => [b.id, b.organisationId]));
  return {
    items: page.map((r) => ({
      id: r.id,
      code: r.code,
      batchId: r.batchId,
      preorderId: r.subjectType === 'PREORDER' ? r.subjectId : null,
      organisationId: r.batchId ? (orgs.get(r.batchId) ?? null) : null,
      score: Math.max(0, Math.min(100, r.score)),
      details: (r.details ?? {}) as Record<string, unknown>,
      resolvedAt: isoOrNull(r.resolvedAt),
      resolution: r.resolution,
      createdAt: r.createdAt.toISOString(),
    })),
    nextCursor: rows.length > query.limit ? (page[page.length - 1]?.id ?? null) : null,
  };
}

/** Re-admits a HELD pre-order whose holding signals are all resolved (counts again; locked if the batch is already FUNDED). */
async function clearHeldPreorder(tx: MoneyTx, preorderId: string, now: Date): Promise<boolean> {
  const preorder = await tx.preorder.findUniqueOrThrow({ where: { id: preorderId } });
  if (preorder.riskStatus !== 'HELD') return false;
  const stillHolding = await tx.riskSignal.findMany({ where: { subjectType: 'PREORDER', subjectId: preorderId, resolvedAt: null } });
  if (stillHolding.some((s) => (s.details as { holds?: boolean } | null)?.holds === true)) return false;
  const batch = await lockBatch(tx, preorder.batchId);
  await lockRow(tx, 'preorders', preorderId);
  await tx.preorder.update({ where: { id: preorderId }, data: { riskStatus: 'CLEAR' } });
  if (COUNTING_STATUSES.includes(preorder.status)) {
    await commitPreorderToBatch(tx, batch, preorder, { fromReserved: true, now });
    if (preorder.status === 'CONFIRMED' && ['FUNDED', 'IN_PRODUCTION'].includes(batch.status)) {
      await transitionPreorder(tx, preorder, 'LOCKED', { lockedAt: now });
    }
  }
  return true;
}

export async function resolveRiskSignal(
  ctx: MoneyContext,
  actor: MoneyActor,
  signalId: string,
  input: { resolution: 'DISMISSED' | 'PREORDER_VOIDED' | 'SELLER_WARNED' | 'SELLER_SUSPENDED'; note?: string },
): Promise<RiskSignalView> {
  const now = ctx.now();
  const signal = await ctx.db.riskSignal.findUnique({ where: { id: signalId } });
  if (!signal) throw notFound('Risk signal');
  if (signal.resolvedAt) throw conflict('This risk signal is already resolved.');
  if (input.resolution === 'PREORDER_VOIDED') {
    if (signal.subjectType !== 'PREORDER') throw conflict('Only pre-order signals can void a pre-order.');
    await voidPreorder(ctx, actor, signal.subjectId, { reason: input.note ?? `Voided after review of ${signal.code}`, riskSignalIds: [signal.id] });
  } else {
    await inTx(ctx.db, async (tx) => {
      const updated = await tx.riskSignal.updateMany({
        where: { id: signalId, resolvedAt: null },
        data: { resolvedAt: now, resolution: input.resolution, resolvedById: actor.userId },
      });
      if (updated.count !== 1) throw conflict('This risk signal is already resolved.');
      const batch = signal.batchId ? await tx.batch.findUnique({ where: { id: signal.batchId }, select: { organisationId: true } }) : null;
      if (input.resolution === 'SELLER_SUSPENDED' && batch) {
        await tx.sellerProfile.updateMany({ where: { organisationId: batch.organisationId }, data: { riskHold: true } });
      }
      if (input.resolution === 'DISMISSED' && signal.subjectType === 'PREORDER') await clearHeldPreorder(tx, signal.subjectId, now);
      await audit(tx, actor, {
        organisationId: batch?.organisationId ?? null,
        action: 'risk_signal.resolved',
        resourceType: 'RiskSignal',
        resourceId: signalId,
        metadata: { code: signal.code, resolution: input.resolution },
        ...(input.note ? { reason: input.note } : {}),
      });
    });
  }
  const page = await ctx.db.riskSignal.findUniqueOrThrow({ where: { id: signalId } });
  const org = page.batchId ? await ctx.db.batch.findUnique({ where: { id: page.batchId }, select: { organisationId: true } }) : null;
  return {
    id: page.id,
    code: page.code,
    batchId: page.batchId,
    preorderId: page.subjectType === 'PREORDER' ? page.subjectId : null,
    organisationId: org?.organisationId ?? null,
    score: Math.max(0, Math.min(100, page.score)),
    details: (page.details ?? {}) as Record<string, unknown>,
    resolvedAt: isoOrNull(page.resolvedAt),
    resolution: page.resolution,
    createdAt: page.createdAt.toISOString(),
  };
}

/** Fraud void (`admin.risk:decide`): full refund, excluded from capital, signals resolved. */
export async function voidPreorder(
  ctx: MoneyContext,
  actor: MoneyActor,
  preorderId: string,
  input: { reason: string; riskSignalIds: string[] },
): Promise<{ refundId: string | null }> {
  const now = ctx.now();
  const head = await ctx.db.preorder.findUnique({ where: { id: preorderId }, select: { batchId: true } });
  if (!head) throw notFound('Pre-order');
  return inTx(ctx.db, async (tx) => {
    await lockBatch(tx, head.batchId);
    await lockRow(tx, 'preorders', preorderId);
    const preorder = await tx.preorder.findUniqueOrThrow({ where: { id: preorderId } });
    if (preorder.riskStatus === 'VOIDED') throw conflict('The pre-order is already voided.');
    if (!['CONFIRMED', 'LOCKED'].includes(preorder.status)) {
      throw conflict('Only paid pre-orders that have not shipped can be voided.', { status: preorder.status });
    }
    const refund = await refundPreorderInTx(tx, preorder, { reason: 'FRAUD_VOID', initiatedBy: actor.userId ? `ADMIN:${actor.userId}` : 'SYSTEM', now, cancelReason: input.reason });
    await tx.preorder.update({ where: { id: preorderId }, data: { riskStatus: 'VOIDED' } });
    await tx.riskSignal.updateMany({
      where: { resolvedAt: null, OR: [{ id: { in: input.riskSignalIds } }, { subjectType: 'PREORDER', subjectId: preorderId }] },
      data: { resolvedAt: now, resolution: 'PREORDER_VOIDED', resolvedById: actor.userId },
    });
    await audit(tx, actor, {
      organisationId: preorder.organisationId,
      action: 'preorder.voided',
      resourceType: 'Preorder',
      resourceId: preorderId,
      reason: input.reason,
      metadata: { refundId: refund?.refundId ?? null, riskSignalIds: input.riskSignalIds },
    });
    return { refundId: refund?.refundId ?? null };
  });
}

/** `POST /admin/batches/:id/risk-hold`: freezes Tranche B/C releases (or lifts the freeze). */
export async function setBatchRiskHold(ctx: MoneyContext, actor: MoneyActor, batchId: string, input: { hold: boolean; reason: string }): Promise<{ riskHold: boolean }> {
  return inTx(ctx.db, async (tx) => {
    const batch = await lockBatch(tx, batchId);
    await tx.batch.update({ where: { id: batchId }, data: { riskHold: input.hold } });
    await audit(tx, actor, {
      organisationId: batch.organisationId,
      action: input.hold ? 'batch.risk_hold_set' : 'batch.risk_hold_lifted',
      resourceType: 'Batch',
      resourceId: batchId,
      reason: input.reason,
    });
    return { riskHold: input.hold };
  });
}

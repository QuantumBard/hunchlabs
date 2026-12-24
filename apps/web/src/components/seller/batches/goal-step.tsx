'use client';

import { useState } from 'react';
import { Badge, Input, Money, formatInr, parseInrToMinor } from '@hunchlabs/ui';
import { sellerCapSentence } from '@/lib/public-data/claims';
import type { BatchDraft, SellerContext, WizardErrors } from '../model/batch-wizard';
import { percentToBps } from '../model/batch-wizard';
import { computeGoalRange } from '../model/goal-calculator';

function count(value: string): number {
  const n = Number(value.replace(/[,\s]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** Plan 03 G20: audience-fit check. Estimates only; never a promise that the batch fills. */
function GoalCalculator({ draft, ctx, onUseGoal }: { draft: BatchDraft; ctx: SellerContext; onUseGoal: (rupees: string) => void }) {
  const firstTier = draft.tiers[0];
  const tierUnitPrice = firstTier ? Math.floor((parseInrToMinor(firstTier.price) ?? 0) / Math.max(1, count(firstTier.unitsPerItem) || 1)) : 0;
  const [pastBuyers, setPastBuyers] = useState('');
  const [followers, setFollowers] = useState('');
  const [interest, setInterest] = useState('');
  const [cold, setCold] = useState('');
  const [unitPrice, setUnitPrice] = useState(tierUnitPrice ? String(tierUnitPrice / 100) : '');
  const [unitCost, setUnitCost] = useState('');
  const [poAmount, setPoAmount] = useState('');

  const advanceBps = percentToBps(draft.advancePct) ?? 0;
  const holdbackBps = percentToBps(draft.holdbackPct) ?? 0;
  const goalMinor = parseInrToMinor(draft.goal);
  const result = computeGoalRange({
    audience: { pastBuyers: count(pastBuyers), instagramFollowers: count(followers), interestSignups: count(interest), coldContacts: count(cold) },
    unitPriceMinor: parseInrToMinor(unitPrice) ?? 0,
    unitCostMinor: parseInrToMinor(unitCost) ?? 0,
    moqUnits: count(draft.moqUnits),
    tierCapMinor: ctx.maxBatchTargetMinor,
    advanceBps,
    dispatchBps: Math.max(0, 10_000 - advanceBps - holdbackBps),
    holdbackBps,
    poAmountMinor: parseInrToMinor(poAmount),
    goalMinor,
  });
  const ready = result.lowerBoundMinor > 0;

  return (
    <div className="flex flex-col gap-gutter-md rounded-sm border border-slate bg-obsidian p-gutter-md">
      <div className="flex flex-col gap-gutter-xs">
        <h3 className="font-title text-title-md text-cloud">Size your goal</h3>
        <p className="font-body text-body-md text-muted">
          A rough check of whether your audience can cover the minimum run. These are estimates for planning only, not a prediction of how many people will pre-order.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-gutter-sm md:grid-cols-4">
        <Input id="g-past" label="Past buyers you can message" inputMode="numeric" value={pastBuyers} onChange={(e) => setPastBuyers(e.target.value)} />
        <Input id="g-followers" label="Instagram followers" inputMode="numeric" value={followers} onChange={(e) => setFollowers(e.target.value)} />
        <Input id="g-interest" label="Interest-list sign-ups" inputMode="numeric" value={interest} onChange={(e) => setInterest(e.target.value)} />
        <Input id="g-cold" label="Other contacts" inputMode="numeric" value={cold} onChange={(e) => setCold(e.target.value)} />
        <Input id="g-price" label="Price per unit (₹)" inputMode="decimal" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} />
        <Input id="g-cost" label="Cost to make per unit (₹)" inputMode="decimal" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} />
        <Input id="g-po" label="Supplier order value (₹, optional)" inputMode="decimal" value={poAmount} onChange={(e) => setPoAmount(e.target.value)} />
      </div>
      {ready ? (
        <div className="flex flex-col gap-gutter-sm" aria-live="polite">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <span className="font-body text-body-md text-cloud">
              Suggested goal: <Money minor={result.lowerBoundMinor} paise="never" /> to <Money minor={Math.max(result.lowerBoundMinor, result.upperBoundMinor)} paise="never" />
            </span>
            {result.aboveCap ? <Badge tone="error">Minimum run is above your limit</Badge> : result.fits ? <Badge tone="success">Your audience looks big enough</Badge> : <Badge tone="warning">Audience may be too small</Badge>}
          </div>
          <ul className="flex flex-col gap-gutter-xs font-body text-body-md text-muted">
            <li>
              Lower end = minimum run ({count(draft.moqUnits)} units) × cost to make. Upper end = what your audience might pre-order (about {result.suggestedMaxUnits} units), capped at your limit.
            </li>
            <li>Aim for at least {result.interestTarget} people on your interest list before you open.</li>
            {goalMinor ? (
              <li>
                At a <Money minor={result.tranches.atGoalMinor} paise="never" /> goal: up to <Money minor={result.tranches.advanceMinor} paise="never" /> when the goal is met (against a verified supplier order),{' '}
                <Money minor={result.tranches.dispatchMinor} paise="never" /> when you ship and <Money minor={result.tranches.holdbackMinor} paise="never" /> after delivery, before fees.
              </li>
            ) : null}
            <li>
              You fund about <Money minor={result.cashGapMinor} paise="never" /> of production yourself until you ship.
            </li>
            <li>{sellerCapSentence(ctx.maxBatchTargetMinor)}</li>
          </ul>
          <div>
            <button
              type="button"
              className="font-label text-label-sm text-accent-red hover:underline"
              onClick={() => onUseGoal(String(Math.ceil(result.lowerBoundMinor / 100)))}
            >
              Use {formatInr(result.lowerBoundMinor, { paise: 'never' })} as my goal
            </button>
          </div>
        </div>
      ) : (
        <p className="font-label text-label-sm text-muted">Enter your minimum run below and a cost per unit to see a range.</p>
      )}
    </div>
  );
}

export function GoalStep({ draft, update, errors, ctx, disabled }: { draft: BatchDraft; update: (patch: Partial<BatchDraft>) => void; errors: WizardErrors; ctx: SellerContext; disabled: boolean }) {
  return (
    <div className="flex flex-col gap-gutter-lg">
      <div className="grid grid-cols-1 gap-gutter-md md:grid-cols-2">
        <Input
          id="b-goal"
          label="Batch goal (₹)"
          required
          inputMode="decimal"
          disabled={disabled}
          value={draft.goal}
          onChange={(e) => update({ goal: e.target.value })}
          error={errors.goal}
          hint="Pre-orders must reach this amount (goods value incl. GST, excluding delivery) by the cutoff, or every buyer is refunded."
        />
        <Input id="b-moq" label="Minimum run (units)" required inputMode="numeric" disabled={disabled} value={draft.moqUnits} onChange={(e) => update({ moqUnits: e.target.value })} error={errors.moqUnits} hint="The smallest run your supplier will make." />
        <Input id="b-max" label="Most units you can make" required inputMode="numeric" disabled={disabled} value={draft.maxUnits} onChange={(e) => update({ maxUnits: e.target.value })} error={errors.maxUnits} hint="Up to 3 × the minimum run. Pre-orders stop at this number." />
        <Input id="b-per-buyer" label="Units per buyer (max)" required inputMode="numeric" disabled={disabled} value={draft.maxUnitsPerBuyer} onChange={(e) => update({ maxUnitsPerBuyer: e.target.value })} error={errors.maxUnitsPerBuyer} />
      </div>
      <GoalCalculator draft={draft} ctx={ctx} onUseGoal={(goal) => update({ goal })} />
    </div>
  );
}

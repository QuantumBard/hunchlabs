'use client';

import { useMemo, useState } from 'react';
import {
  buildReleasePolicy,
  computeNetProceeds,
  computeTrancheBreakdown,
  DEFAULT_FEE_SCHEDULE,
  type GstRegistrationMode,
} from '@hunchlabs/domain';
import { Card, DemoDataBadge } from '@hunchlabs/ui';

const GST_RATE_OPTIONS = [
  { bps: 0, label: '0% (exempt or nil-rated)' },
  { bps: 500, label: '5%' },
  { bps: 1200, label: '12%' },
  { bps: 1800, label: '18%' },
] as const;

const GST_MODE_OPTIONS: ReadonlyArray<{ mode: GstRegistrationMode; label: string }> = [
  { mode: 'REGULAR', label: 'GST-registered (regular)' },
  { mode: 'COMPOSITION', label: 'Composition scheme' },
  { mode: 'UNREGISTERED_ENROLLED', label: 'Not GST-registered (enrolled)' },
];

const MAX_RUPEES = 10_000_000;
const PAISE = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const formatPaise = (minor: bigint): string => PAISE.format(Number(minor) / 100);
const bpsToPct = (bps: number): string => `${(bps / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}%`;
const POLICY = buildReleasePolicy('NEW');
const FOUNDING_SCHEDULE = { ...DEFAULT_FEE_SCHEDULE, successFeeBps: 0 };

/**
 * Payout estimate (Plan 03 §6.1, G20 public version). Uses the same domain functions as the
 * ledger: fee and withholdings from `computeNetProceeds`, timing from the default NEW-seller
 * release policy via `computeTrancheBreakdown`. Shows the default policy only.
 */
export function PayoutCalculator({ defaultRupees }: { defaultRupees: number }) {
  const [rupees, setRupees] = useState<number>(defaultRupees);
  const [gstRateBps, setGstRateBps] = useState<number>(500);
  const [gstMode, setGstMode] = useState<GstRegistrationMode>('REGULAR');
  const [foundingMaker, setFoundingMaker] = useState(false);

  const schedule = foundingMaker ? FOUNDING_SCHEDULE : DEFAULT_FEE_SCHEDULE;
  const result = useMemo(() => {
    const safeRupees = Number.isFinite(rupees) ? Math.min(Math.max(rupees, 0), MAX_RUPEES) : 0;
    const grossMinor = BigInt(Math.round(safeRupees * 100));
    try {
      const proceeds = computeNetProceeds({
        lines: [{ grossMinor, gstRateBps }],
        gstMode,
        schedule,
      });
      const tranches = computeTrancheBreakdown({ proceeds, policy: POLICY });
      return { proceeds, tranches };
    } catch {
      return null;
    }
  }, [rupees, gstRateBps, gstMode, schedule]);
  const rateApplies = gstMode === 'REGULAR';

  return (
    <Card id="calculator" variant="elevated" redEdge className="flex flex-col gap-gutter-lg scroll-mt-28">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <h3 className="font-title text-title-lg text-cloud">What you receive, and when</h3>
        <DemoDataBadge label="Estimate. Your batch page shows your exact terms." />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
        <label className="flex flex-col gap-gutter-xs" htmlFor="calc-value">
          <span className="font-label text-label-sm text-cloud">Value of the orders you dispatch (₹, incl. GST)</span>
          <input
            id="calc-value"
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_RUPEES}
            step={500}
            value={Number.isFinite(rupees) ? rupees : ''}
            onChange={(event) => setRupees(event.target.valueAsNumber)}
            className="rounded-sm bg-obsidian border border-slate px-gutter-md py-2.5 font-body text-body-md text-cloud tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red"
          />
        </label>
        <label className="flex flex-col gap-gutter-xs" htmlFor="calc-gst">
          <span className="font-label text-label-sm text-cloud">GST rate on your product (by its HSN code)</span>
          <select
            id="calc-gst"
            value={gstRateBps}
            disabled={!rateApplies}
            aria-describedby={rateApplies ? undefined : 'calc-gst-hint'}
            onChange={(event) => setGstRateBps(Number(event.target.value))}
            className="rounded-sm bg-obsidian border border-slate px-gutter-md py-2.5 font-body text-body-md text-cloud disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red"
          >
            {GST_RATE_OPTIONS.map((option) => (
              <option key={option.bps} value={option.bps}>
                {option.label}
              </option>
            ))}
          </select>
          {rateApplies ? null : (
            <span id="calc-gst-hint" className="font-label text-label-sm text-muted">
              You don’t charge GST on your product in this mode.
            </span>
          )}
        </label>
        <label className="flex flex-col gap-gutter-xs" htmlFor="calc-mode">
          <span className="font-label text-label-sm text-cloud">Your GST registration</span>
          <select
            id="calc-mode"
            value={gstMode}
            onChange={(event) => setGstMode(event.target.value as GstRegistrationMode)}
            className="rounded-sm bg-obsidian border border-slate px-gutter-md py-2.5 font-body text-body-md text-cloud focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red"
          >
            {GST_MODE_OPTIONS.map((option) => (
              <option key={option.mode} value={option.mode}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-gutter-sm self-end min-h-[44px]" htmlFor="calc-founding">
          <input
            id="calc-founding"
            type="checkbox"
            checked={foundingMaker}
            onChange={(event) => setFoundingMaker(event.target.checked)}
            className="w-5 h-5 accent-[var(--color-signal-red,#C62828)]"
          />
          <span className="font-body text-body-md text-cloud">Founding Maker, first batch (0% success fee)</span>
        </label>
      </div>

      {result ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
          <div className="flex flex-col gap-gutter-sm">
            <h4 className="font-title text-title-md text-cloud">Fees and withholdings</h4>
            <dl className="flex flex-col divide-y divide-slate/60 font-body text-body-md">
              <div className="flex justify-between gap-gutter-md py-2">
                <dt className="text-muted">Order value you dispatched</dt>
                <dd className="text-cloud tabular-nums">{formatPaise(result.proceeds.grossMinor)}</dd>
              </div>
              <div className="flex justify-between gap-gutter-md py-2">
                <dt className="text-muted">HunchLabs success fee ({bpsToPct(schedule.successFeeBps)})</dt>
                <dd className="text-cloud tabular-nums">− {formatPaise(result.proceeds.successFeeMinor)}</dd>
              </div>
              <div className="flex justify-between gap-gutter-md py-2">
                <dt className="text-muted">GST at {bpsToPct(schedule.gstOnFeeBps)} on our fee</dt>
                <dd className="text-cloud tabular-nums">− {formatPaise(result.proceeds.gstOnFeeMinor)}</dd>
              </div>
              <div className="flex justify-between gap-gutter-md py-2">
                <dt className="text-muted">
                  {gstMode === 'UNREGISTERED_ENROLLED'
                    ? 'TCS (not collected when you are not GST-registered)'
                    : `TCS (statutory, ${bpsToPct(schedule.tcsBps)} of taxable value)`}
                </dt>
                <dd className="text-cloud tabular-nums">− {formatPaise(result.proceeds.tcsMinor)}</dd>
              </div>
              <div className="flex justify-between gap-gutter-md py-2">
                <dt className="text-muted">TDS (statutory, {bpsToPct(schedule.tdsBps)})</dt>
                <dd className="text-cloud tabular-nums">− {formatPaise(result.proceeds.tdsMinor)}</dd>
              </div>
              <div className="flex justify-between gap-gutter-md py-2">
                <dt className="text-cloud">You receive</dt>
                <dd className="text-accent-red font-title text-title-md tabular-nums">
                  {formatPaise(result.proceeds.netToSellerMinor)}
                </dd>
              </div>
            </dl>
            <p className="font-label text-label-sm text-muted">
              TCS and TDS are tax withholdings credited to you, not HunchLabs fees. GST on your product is yours to
              pay as usual.
            </p>
          </div>

          <div className="flex flex-col gap-gutter-sm">
            <h4 className="font-title text-title-md text-cloud">When each part is paid (default for a first batch)</h4>
            <ol className="flex flex-col gap-gutter-sm">
              <li className="rounded-sm bg-obsidian border border-slate p-gutter-md flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-accent-red">When the goal is met</span>
                <span className="font-title text-title-md text-cloud tabular-nums">
                  Up to {formatPaise(result.tranches.advance.netMinor)}
                </span>
                <span className="font-label text-label-sm text-muted">
                  {`Up to ${bpsToPct(POLICY.advanceBps)}, against a verified supplier order and never more than that order. No deductions.`}
                </span>
              </li>
              <li className="rounded-sm bg-obsidian border border-slate p-gutter-md flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-muted">When you dispatch</span>
                <span className="font-title text-title-md text-cloud tabular-nums">
                  {formatPaise(result.tranches.dispatch.netMinor)}
                </span>
                <span className="font-label text-label-sm text-muted">
                  {`${bpsToPct(POLICY.dispatchBps)}, minus the fee and withholdings above.`}
                </span>
              </li>
              <li className="rounded-sm bg-obsidian border border-slate p-gutter-md flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-muted">After the delivery window</span>
                <span className="font-title text-title-md text-cloud tabular-nums">
                  {formatPaise(result.tranches.holdback.netMinor)}
                </span>
                <span className="font-label text-label-sm text-muted">{`The last ${bpsToPct(POLICY.holdbackBps)}.`}</span>
              </li>
            </ol>
          </div>
        </div>
      ) : (
        <p role="alert" className="font-body text-body-md text-muted">
          Enter an order value to see the estimate.
        </p>
      )}

      <p className="font-label text-label-sm text-muted">
        If your batch doesn’t reach its goal, you pay nothing and every buyer gets a full refund. This estimate shows how
        money moves if a batch is dispatched; it doesn’t predict whether a batch will reach its goal.
      </p>
    </Card>
  );
}

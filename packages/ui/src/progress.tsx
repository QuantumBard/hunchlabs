import { cn } from './utils.js';
import { formatBpsPercent, formatInr } from './money.js';

/**
 * Batch funding progress (Plan 02 §14.4, Plan 03 §3.6 dark-pattern rules).
 *
 * The API decides visibility: public payloads carry `progress: null` until the batch reaches 10%
 * of its goal or 10 buyers, and once shown it is never hidden again. This component never invents
 * numbers: with `null` it says the batch has just opened and shows no bar.
 */
export interface FundingProgressData {
  pctBps: number;
  committedCapitalMinor: number;
  buyerCount: number;
  remainingUnits?: number | null | undefined;
  soldOut?: boolean | undefined;
}

export interface FundingProgressProps {
  progress: FundingProgressData | null;
  targetCapitalMinor: number;
  /**
   * `public` (default): batch pages; `seller`: the maker's own view, which always has numbers and
   * says whether buyers can see them yet.
   */
  audience?: 'public' | 'seller';
  /** Seller view: whether the public page currently shows progress. */
  publiclyVisible?: boolean | undefined;
  /** Copy for the "no public progress yet" state. */
  hiddenLabel?: string | undefined;
  className?: string | undefined;
}

/** Bar width for basis points, clamped to 0–100% (over-subscription still shows a full bar). */
export function progressBarWidthPct(pctBps: number): number {
  if (!Number.isFinite(pctBps) || pctBps <= 0) return 0;
  return Math.min(10_000, Math.trunc(pctBps)) / 100;
}

function buyersLabel(count: number): string {
  return `${count.toLocaleString('en-IN')} ${count === 1 ? 'buyer' : 'buyers'}`;
}

export function FundingProgress({
  progress,
  targetCapitalMinor,
  audience = 'public',
  publiclyVisible,
  hiddenLabel = 'Just opened. Progress shows once 10% of the goal or 10 buyers are in.',
  className,
}: FundingProgressProps) {
  if (!progress) {
    return (
      <div className={cn('flex flex-col gap-gutter-xs', className)} data-progress="hidden">
        <p className="font-label text-label-sm text-muted">
          Batch goal <span className="text-cloud tabular-nums">{formatInr(targetCapitalMinor, { paise: 'never' })}</span>
        </p>
        <p className="font-body text-body-md text-muted">{hiddenLabel}</p>
      </div>
    );
  }

  const width = progressBarWidthPct(progress.pctBps);
  const pctText = formatBpsPercent(progress.pctBps, { floor: true });
  const showRemaining =
    typeof progress.remainingUnits === 'number' && progress.remainingUnits > 0 && !progress.soldOut;

  return (
    <div className={cn('flex flex-col gap-gutter-sm', className)} data-progress="visible">
      <div className="flex flex-wrap items-baseline justify-between gap-gutter-sm">
        <p className="font-title text-title-md text-cloud tabular-nums">
          {formatInr(progress.committedCapitalMinor, { paise: 'never' })}
          <span className="font-label text-label-sm text-muted">
            {' '}
            of {formatInr(targetCapitalMinor, { paise: 'never' })} batch goal
          </span>
        </p>
        <p className="font-label text-label-lg text-cloud tabular-nums">{pctText}</p>
      </div>
      <div
        role="progressbar"
        aria-label="Batch goal progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.floor(width)}
        aria-valuetext={`${pctText} of the batch goal`}
        className="h-2 w-full overflow-hidden rounded-full bg-obsidian border border-slate"
      >
        <div className="h-full rounded-full bg-dark-primary transition-[width] duration-state-change" style={{ width: `${width}%` }} />
      </div>
      <p className="font-label text-label-sm text-muted tabular-nums">
        {buyersLabel(progress.buyerCount)}
        {progress.soldOut ? ' · Sold out' : null}
        {showRemaining ? ` · ${progress.remainingUnits?.toLocaleString('en-IN')} left` : null}
      </p>
      {audience === 'seller' && publiclyVisible === false ? (
        <p className="font-label text-label-sm text-muted">
          Buyers see progress once you reach 10% of the goal or 10 buyers. After that it stays visible.
        </p>
      ) : null}
    </div>
  );
}

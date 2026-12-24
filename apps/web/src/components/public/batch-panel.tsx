import Link from 'next/link';
import type { PublicBatchDto } from '@hunchlabs/contracts';
import { Badge, FundingProgress, Money, type BadgeTone } from '@hunchlabs/ui';
import { BATCH_PHASE_LABELS, batchPhase, batchStatusLabel, fromPriceMinor, isAcceptingPreorders, preorderDeadline, type BatchPhase } from '@/lib/public-data/batch-state';
import { aboutUnitsLabel, batchRuleSentence } from '@/lib/public-data/claims';
import { formatIstDateTime } from '@/lib/public-data/format';
import { Countdown } from './countdown';
import { NotifyMeForm } from './notify-me-form';
import { CTA_CLASSES } from './public-frame';

const PHASE_TONE: Record<BatchPhase, BadgeTone> = {
  upcoming: 'neutral',
  open: 'primary',
  paused: 'warning',
  goal_met: 'success',
  not_met: 'neutral',
  in_production: 'success',
  shipping: 'success',
  delivered: 'success',
  cancelled: 'neutral',
  unavailable: 'neutral',
};

/** What a visitor can do now, per phase. Interest is never shown as demand. */
function PhaseMessage({ batch, phase, productId }: { batch: PublicBatchDto; phase: BatchPhase; productId: string }) {
  const maker = batch.seller.displayName;
  switch (phase) {
    case 'upcoming':
      return (
        <div className="flex flex-col gap-gutter-sm">
          <p className="font-body text-body-md text-cloud">Pre-orders open {formatIstDateTime(batch.opensAt)}.</p>
          <NotifyMeForm target={{ kind: 'batch', batchId: batch.id }} about="when this batch opens" makerName={maker} />
        </div>
      );
    case 'paused':
      return <p className="font-body text-body-md text-cloud">{maker} has paused pre-orders for now. Existing pre-orders are unaffected.</p>;
    case 'goal_met':
      return <p className="font-body text-body-md text-cloud">This batch reached its goal and is going ahead.</p>;
    case 'not_met':
      return (
        <div className="flex flex-col gap-gutter-sm">
          <p className="font-body text-body-md text-cloud">This batch didn&apos;t reach its goal, so it won&apos;t be made. Everyone who pre-ordered is refunded in full.</p>
          <NotifyMeForm target={{ kind: 'product', productId }} about={`if ${maker} opens a new batch`} makerName={maker} />
        </div>
      );
    case 'in_production':
    case 'shipping':
    case 'delivered':
      return (
        <div className="flex flex-col gap-gutter-sm">
          <p className="font-body text-body-md text-cloud">{BATCH_PHASE_LABELS[phase]}. This batch is closed to new pre-orders.</p>
          <NotifyMeForm target={{ kind: 'product', productId }} about={`when ${maker} opens the next batch`} makerName={maker} />
        </div>
      );
    case 'cancelled':
      return <p className="font-body text-body-md text-cloud">{maker} cancelled this batch. Everyone who pre-ordered is refunded in full.</p>;
    default:
      return null;
  }
}

/** Status, progress, the real countdown and the call to action for one batch. */
export function BatchPanel({ batch, productId }: { batch: PublicBatchDto; productId: string }) {
  const phase = batchPhase(batch.status);
  const accepting = isAcceptingPreorders(batch);
  const deadline = preorderDeadline(batch);
  const allSoldOut = batch.tiers.length > 0 && batch.tiers.every((tier) => tier.soldOut);
  const about = aboutUnitsLabel(batch.tiers, batch.targetCapitalMinor);

  return (
    <section aria-labelledby="batch-status" className="flex flex-col gap-gutter-md rounded-md border border-slate bg-carbon p-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <h2 id="batch-status" className="font-label text-label-lg text-muted">
          Batch #{batch.number}
        </h2>
        <Badge tone={PHASE_TONE[phase]} dot={accepting}>
          {batchStatusLabel(batch.status, { accepting, soldOut: allSoldOut })}
        </Badge>
      </div>

      {phase !== 'upcoming' ? (
        <FundingProgress
          progress={batch.progress}
          targetCapitalMinor={batch.targetCapitalMinor}
          {...(phase === 'open' || phase === 'paused' ? {} : { hiddenLabel: 'Progress for this batch was not made public.' })}
        />
      ) : null}

      <p className="font-body text-body-md text-muted">
        {batchRuleSentence(batch.targetCapitalMinor, deadline)}
        {about ? ` That's ${about}.` : ''}
      </p>

      {phase === 'open' ? <Countdown deadline={deadline} className="font-body text-body-md text-muted" /> : null}

      {accepting ? (
        <div className="flex flex-col gap-gutter-xs">
          <Link href={`/checkout/${batch.publicCode}`} className={CTA_CLASSES}>
            Pre-order from&nbsp;<Money minor={fromPriceMinor(batch)} />
          </Link>
          <span className="font-label text-label-sm text-muted">You see the full price, with delivery, before you pay.</span>
        </div>
      ) : phase === 'open' && allSoldOut ? (
        <p className="font-body text-body-md text-cloud">Every option in this batch is sold out.</p>
      ) : (
        <PhaseMessage batch={batch} phase={phase} productId={productId} />
      )}
    </section>
  );
}

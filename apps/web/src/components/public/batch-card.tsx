import Link from 'next/link';
import type { PublicBatchCardDto } from '@hunchlabs/contracts';
import { Badge, FundingProgress, Money } from '@hunchlabs/ui';
import { batchPhase, batchStatusLabel } from '@/lib/public-data/batch-state';
import { formatIstDate } from '@/lib/public-data/format';

/** Discovery card: real progress only once public; no interest counts. */
export function BatchCard({ card, showProduct = true }: { card: PublicBatchCardDto; showProduct?: boolean }) {
  const phase = batchPhase(card.status);
  return (
    <Link href={`/b/${card.publicCode}`} className="block h-full">
      <article className="flex h-full flex-col gap-gutter-sm rounded-md border border-slate bg-carbon p-gutter-md transition-colors hover:border-accent-red/60">
        {showProduct && card.product.primaryImageUrl ? (
          <img src={card.product.primaryImageUrl} alt="" loading="lazy" className="aspect-[4/3] w-full rounded-sm object-cover" />
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
          <span className="font-label text-label-sm text-muted">Batch #{card.number}</span>
          <Badge tone={phase === 'open' ? 'primary' : 'neutral'} dot={phase === 'open' && card.status !== 'CLOSING'}>
            {batchStatusLabel(card.status)}
          </Badge>
        </div>
        {showProduct ? <h3 className="font-title text-title-md text-cloud">{card.product.title}</h3> : null}
        {phase === 'open' || card.progress ? <FundingProgress progress={card.progress} targetCapitalMinor={card.targetCapitalMinor} /> : null}
        <p className="mt-auto font-label text-label-sm text-muted">
          From <Money minor={card.minPriceMinor} className="text-cloud" />
          {phase === 'open' || phase === 'upcoming' ? ` · closes ${formatIstDate(card.cutoffAt)}` : ` · dispatch by ${formatIstDate(card.estDispatchBy)}`}
        </p>
      </article>
    </Link>
  );
}

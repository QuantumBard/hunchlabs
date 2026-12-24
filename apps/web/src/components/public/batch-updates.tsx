import type { BatchUpdateDto } from '@hunchlabs/contracts';
import { formatIstDateTime } from '@/lib/public-data/format';

/** Maker updates posted to buyers (newest first). */
export function BatchUpdates({ updates, makerName }: { updates: readonly BatchUpdateDto[]; makerName: string }) {
  if (updates.length === 0) return null;
  const sorted = [...updates].sort((a, b) => Date.parse(b.postedAt) - Date.parse(a.postedAt));
  return (
    <section aria-labelledby="batch-updates" className="flex flex-col gap-gutter-md">
      <h2 id="batch-updates" className="font-title text-title-md text-cloud">
        Updates from {makerName}
      </h2>
      <ol className="flex flex-col gap-gutter-md">
        {sorted.map((update) => (
          <li key={update.id} className="flex flex-col gap-gutter-xs rounded-sm border border-slate p-gutter-md">
            <span className="font-label text-label-sm text-muted">{formatIstDateTime(update.postedAt)}</span>
            <h3 className="font-label text-label-lg text-cloud">{update.title}</h3>
            <p className="whitespace-pre-line font-body text-body-md text-muted">{update.body}</p>
            {update.imageUrls.length > 0 ? (
              <div className="flex flex-wrap gap-gutter-xs">
                {update.imageUrls.map((url) => (
                  <img key={url} src={url} alt="" loading="lazy" className="h-24 w-24 rounded-sm object-cover" />
                ))}
              </div>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}

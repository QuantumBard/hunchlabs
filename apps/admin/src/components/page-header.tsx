import type { ReactNode } from 'react';

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <header className="flex flex-col gap-gutter-sm md:flex-row md:items-end md:justify-between">
      <div className="flex flex-col gap-gutter-xs">
        <h1 className="font-headline text-headline-md text-cloud">{title}</h1>
        {description ? <p className="text-body-md text-muted max-w-3xl">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-gutter-sm">{actions}</div> : null}
    </header>
  );
}

export function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-gutter-md rounded-md border border-slate bg-carbon/60 p-gutter-lg">
      <div className="flex flex-col gap-gutter-xs">
        <h2 className="font-title text-title-md text-cloud">{title}</h2>
        {description ? <p className="text-body-md text-muted">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

export function KeyValueList({ items }: { items: ReadonlyArray<readonly [string, ReactNode]> }) {
  return (
    <dl className="grid grid-cols-1 gap-x-gutter-lg gap-y-gutter-sm sm:grid-cols-[minmax(160px,220px)_1fr]">
      {items.map(([term, value]) => (
        <div key={term} className="contents">
          <dt className="font-label text-label-sm text-muted">{term}</dt>
          <dd className="text-body-md text-cloud break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

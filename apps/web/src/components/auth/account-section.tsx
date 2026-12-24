import type { ReactNode } from 'react';
import { Card } from '@hunchlabs/ui';

/** A titled card on the account pages. */
export function AccountSection({
  id,
  title,
  description,
  action,
  children,
}: {
  id: string;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card variant="surface" className="p-gutter-lg flex flex-col gap-gutter-md" aria-labelledby={`${id}-title`}>
      <div className="flex flex-wrap items-start justify-between gap-gutter-sm">
        <div className="flex flex-col gap-gutter-xs">
          <h2 id={`${id}-title`} className="font-title text-title-md text-cloud">
            {title}
          </h2>
          {description ? <div className="font-body text-body-md text-muted">{description}</div> : null}
        </div>
        {action}
      </div>
      {children}
    </Card>
  );
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

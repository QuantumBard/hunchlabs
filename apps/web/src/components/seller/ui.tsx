'use client';

import { useCallback, useState, type ReactNode } from 'react';
import { AlertTriangle, Info } from 'lucide-react';
import { Card, StatePanel, cn } from '@hunchlabs/ui';
import { apiRequestId, describeApiError, isNotAvailableYet } from '@/lib/api/errors';

/** Titled card section used across the seller workspace and buyer area. */
export function Section({
  title,
  description,
  actions,
  children,
  className,
  id,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <Card className={cn('flex flex-col gap-gutter-md', className)} id={id} aria-labelledby={id ? `${id}-title` : undefined}>
      <div className="flex flex-wrap items-start justify-between gap-gutter-sm">
        <div className="flex min-w-0 flex-col gap-gutter-xs">
          <h2 id={id ? `${id}-title` : undefined} className="font-title text-title-md text-cloud">
            {title}
          </h2>
          {description ? <div className="font-body text-body-md text-muted">{description}</div> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-gutter-sm">{actions}</div> : null}
      </div>
      {children}
    </Card>
  );
}

/**
 * Inline error/notice banner. Pass an API error to show its message and request id. For a deferred
 * endpoint, `unavailable` replaces a 404/501 with a calm "not available yet" note.
 */
export function Notice({
  tone: toneProp = 'error',
  error,
  unavailable,
  children,
  className,
}: {
  tone?: 'error' | 'warning' | 'info';
  error?: unknown;
  unavailable?: string;
  children?: ReactNode;
  className?: string;
}) {
  const notYet = children === undefined && unavailable !== undefined && isNotAvailableYet(error);
  const tone = notYet ? 'info' : toneProp;
  const message = children ?? (notYet ? unavailable : error ? describeApiError(error) : null);
  if (!message) return null;
  const requestId = error && !notYet ? apiRequestId(error) : null;
  const Icon = tone === 'info' ? Info : AlertTriangle;
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-gutter-sm rounded-sm border px-gutter-md py-gutter-sm font-body text-body-md',
        tone === 'error' ? 'border-error bg-primary-container/40 text-on-primary-container' : null,
        tone === 'warning' ? 'border-warning bg-warning/10 text-cloud' : null,
        tone === 'info' ? 'border-slate bg-obsidian text-cloud' : null,
        className,
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="flex flex-col gap-gutter-xs">
        <span>{message}</span>
        {requestId ? <span className="font-label text-label-sm text-muted">Reference: {requestId}</span> : null}
      </div>
    </div>
  );
}

/** Loading / error / empty wrapper for `useApiQuery` results. */
export function QueryState<T>({
  query,
  loadingLabel = 'Loading',
  empty,
  unavailable,
  children,
}: {
  query: { data: T | undefined; error: unknown; loading: boolean; reload: () => void };
  loadingLabel?: string;
  empty?: (data: T) => ReactNode | null;
  /** Shown instead of the error panel when a deferred endpoint answers 404/501. */
  unavailable?: string;
  children: (data: T) => ReactNode;
}) {
  if (query.loading && query.data === undefined) return <StatePanel kind="loading" title={loadingLabel} description="" />;
  if (query.error && query.data === undefined && unavailable !== undefined && isNotAvailableYet(query.error)) {
    return <Notice tone="info">{unavailable}</Notice>;
  }
  if (query.error && query.data === undefined) {
    return (
      <StatePanel
        kind="error"
        title="This didn't load"
        description={describeApiError(query.error)}
        requestId={apiRequestId(query.error) ?? undefined}
        actionLabel="Try again"
        onAction={query.reload}
      />
    );
  }
  if (query.data === undefined) return null;
  const emptyNode = empty?.(query.data);
  if (emptyNode) return <>{emptyNode}</>;
  return <>{children(query.data)}</>;
}

/** Two-column facts list. */
export function Facts({ items, className }: { items: ReadonlyArray<{ label: string; value: ReactNode }>; className?: string }) {
  return (
    <dl className={cn('grid grid-cols-1 gap-x-gutter-lg gap-y-gutter-sm sm:grid-cols-2', className)}>
      {items.map((item) => (
        <div key={item.label} className="flex flex-col gap-0.5">
          <dt className="font-label text-label-sm text-muted">{item.label}</dt>
          <dd className="font-body text-body-md text-cloud">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export type ActionResult<T> = { ok: true; value: T } | { ok: false; error: unknown };

export interface ActionState {
  pending: boolean;
  error: unknown;
  /** Runs `fn`, tracking pending/error. Never throws: check `result.ok`. */
  run: <T>(fn: () => Promise<T>) => Promise<ActionResult<T>>;
  clear: () => void;
}

/** Pending/error tracking for a button or form submit. */
export function useAction(): ActionState {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<ActionResult<T>> => {
    setPending(true);
    setError(null);
    try {
      return { ok: true, value: await fn() };
    } catch (caught) {
      setError(caught);
      return { ok: false, error: caught };
    } finally {
      setPending(false);
    }
  }, []);
  const clear = useCallback(() => setError(null), []);
  return { pending, error, run, clear };
}

/** Simple responsive table. */
export function DataTable({
  caption,
  columns,
  rows,
  empty = 'Nothing here yet.',
}: {
  caption: string;
  columns: readonly string[];
  rows: ReadonlyArray<{ key: string; cells: readonly ReactNode[] }>;
  empty?: string;
}) {
  if (rows.length === 0) return <p className="font-body text-body-md text-muted">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] border-collapse text-left">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-slate">
            {columns.map((column) => (
              <th key={column} scope="col" className="px-2 py-2 font-label text-label-sm text-muted">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-b border-slate/60 last:border-b-0">
              {row.cells.map((cell, index) => (
                <td key={index} className="px-2 py-2 align-top font-body text-body-md text-cloud">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

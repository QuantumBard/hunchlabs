import type { ReactNode } from 'react';
import { AlertTriangle, CloudOff, FolderOpen, Lock, Wrench } from 'lucide-react';
import { Badge } from './badge.js';
import { Button } from './button.js';
import { cn } from './utils.js';

export type StateKind = 'empty' | 'loading' | 'error' | 'permission' | 'offline' | 'maintenance';

export interface StatePanelProps {
  kind: StateKind;
  title: string;
  description: string;
  requestId?: string | undefined;
  actionLabel?: string | undefined;
  onAction?: (() => void) | undefined;
  actionHref?: string | undefined;
  className?: string | undefined;
}

const ICONS: Record<Exclude<StateKind, 'loading'>, typeof FolderOpen> = {
  empty: FolderOpen,
  error: AlertTriangle,
  permission: Lock,
  offline: CloudOff,
  maintenance: Wrench,
};

export function StatePanel({
  kind,
  title,
  description,
  requestId,
  actionLabel,
  onAction,
  actionHref,
  className,
}: StatePanelProps) {
  if (kind === 'loading') {
    return (
      <div
        aria-label={title}
        aria-busy="true"
        className={cn('grid grid-cols-1 md:grid-cols-3 gap-gutter-md', className)}
      >
        {[0, 1, 2].map((card) => (
          <div
            key={card}
            className="rounded-md bg-carbon border border-slate p-gutter-lg flex flex-col gap-gutter-sm animate-pulse"
          >
            <div className="h-4 w-24 rounded-sm bg-slate" />
            <div className="h-8 w-32 rounded-sm bg-slate" />
            <div className="h-3 w-full rounded-sm bg-obsidian" />
          </div>
        ))}
      </div>
    );
  }

  const Icon = ICONS[kind];
  const isError = kind === 'error';

  return (
    <div
      role={isError ? 'alert' : undefined}
      className={cn(
        'rounded-md bg-carbon border p-gutter-lg flex flex-col items-start gap-gutter-sm',
        isError ? 'border-error' : 'border-slate',
        className,
      )}
    >
      <div className="w-full flex flex-wrap items-center justify-between gap-gutter-xs">
        <div className="flex items-center gap-gutter-sm">
          <Icon
            className={cn('w-5 h-5 shrink-0', kind === 'maintenance' ? 'text-muted' : 'text-accent-red')}
            aria-hidden="true"
          />
          <h2 className="font-title text-title-md text-cloud">{title}</h2>
        </div>
        {requestId ? (
          <span className="font-label text-label-sm text-muted tabular-nums">Request ID: {requestId}</span>
        ) : null}
      </div>
      <p className="font-body text-body-md text-muted max-w-prose">{description}</p>
      {actionLabel && onAction ? (
        <Button variant={isError ? 'primary' : 'secondary'} size="sm" onClick={onAction}>
          {actionLabel}
        </Button>
      ) : null}
      {actionLabel && actionHref && !onAction ? (
        <a
          href={actionHref}
          className="inline-flex items-center justify-center rounded-full bg-dark-primary text-dark-on-primary px-4 py-2 font-label text-label-sm hover:bg-signal-red"
        >
          {actionLabel}
        </a>
      ) : null}
    </div>
  );
}

export function DemoDataBadge({ label = 'Illustrative / Demo Data', children }: { label?: string; children?: ReactNode }) {
  return (
    <Badge tone="demo" dot>
      {children ?? label}
    </Badge>
  );
}

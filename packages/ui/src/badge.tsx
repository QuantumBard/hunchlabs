import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from './utils.js';

export type BadgeTone = 'neutral' | 'primary' | 'success' | 'warning' | 'error' | 'demo';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  dot?: boolean;
  children: ReactNode;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'border border-slate bg-obsidian text-muted',
  primary: 'border border-accent-red/50 bg-primary-container text-on-primary-container',
  success: 'border border-success bg-success/20 text-cloud',
  warning: 'border border-warning bg-warning/20 text-cloud',
  error: 'border border-error bg-primary-container text-on-primary-container',
  demo: 'border border-accent-red/40 bg-primary-container/60 text-on-primary-container',
};

export function Badge({ tone = 'neutral', dot = false, className, children, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-gutter-xs rounded-full px-2.5 py-0.5 font-label text-label-sm',
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    >
      {dot ? <span className="w-1.5 h-1.5 rounded-full bg-signal-red shrink-0" aria-hidden="true" /> : null}
      <span>{children}</span>
    </span>
  );
}

import { cn } from './utils.js';

export interface BrandMarkProps {
  label?: string | undefined;
  tag?: string | undefined;
  compact?: boolean | undefined;
  className?: string | undefined;
}

export function BrandMark({ label = 'HunchLabs', tag, compact = false, className }: BrandMarkProps) {
  return (
    <span className={cn('inline-flex items-center gap-gutter-sm', className)}>
      <span
        className={cn(
          'rounded-sm bg-dark-primary flex items-center justify-center text-dark-on-primary font-title tracking-tight shrink-0',
          compact ? 'w-7 h-7 text-label-lg' : 'w-8 h-8 text-title-md',
        )}
        aria-hidden="true"
      >
        H
      </span>
      <span className="font-title text-title-md text-cloud tracking-tight">{label}</span>
      {tag ? (
        <span className="rounded-full border border-slate bg-obsidian px-2.5 py-0.5 font-label text-label-sm text-muted">
          {tag}
        </span>
      ) : null}
    </span>
  );
}

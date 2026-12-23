import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from './utils.js';

export type CardVariant = 'elevated' | 'surface' | 'glass' | 'interactive' | 'light';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  redEdge?: boolean;
  children: ReactNode;
}

const CARD_VARIANTS: Record<CardVariant, string> = {
  elevated:
    'bg-gradient-to-b from-carbon to-obsidian border border-slate text-cloud shadow-[0_20px_48px_-14px_rgba(0,0,0,0.9)]',
  surface: 'bg-carbon border border-slate text-cloud',
  glass: 'bg-carbon/75 backdrop-blur-md border border-slate text-cloud',
  interactive:
    'bg-carbon border border-slate text-cloud transition-all duration-state-change ease-state-change hover:-translate-y-0.5 hover:border-accent-red/60',
  light:
    'bg-light-surface-container border border-light-outline text-light-on-surface shadow-[0_12px_32px_-8px_rgba(8,9,11,0.12)]',
};

export function Card({
  variant = 'surface',
  redEdge = false,
  className,
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={cn(
        'rounded-md p-gutter-lg',
        CARD_VARIANTS[variant],
        redEdge && 'red-edge-top',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

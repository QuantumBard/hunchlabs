'use client';

import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from './utils.js';

export interface TabOption<T extends string> {
  id: T;
  label: string;
  count?: number;
}

export interface TabsProps<T extends string> {
  items: ReadonlyArray<TabOption<T>>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  className?: string;
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  className,
}: TabsProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn('flex overflow-x-auto items-center gap-gutter-xs pb-1', className)}
    >
      {items.map((item) => {
        const selected = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(item.id)}
            className={cn(
              'shrink-0 min-h-[36px] rounded-full px-gutter-md py-1.5 font-label text-label-sm transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red',
              selected
                ? 'bg-dark-primary text-dark-on-primary'
                : 'border border-slate bg-carbon text-muted hover:text-cloud',
            )}
          >
            <span>{item.label}</span>
            {typeof item.count === 'number' ? (
              <span className="ml-1.5 tabular-nums opacity-80">({item.count})</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export interface StepItem {
  id: string;
  label: string;
}

export interface StepperBarProps {
  steps: ReadonlyArray<StepItem>;
  activeIndex: number;
  onSelectStep?: (index: number) => void;
}

export function StepperBar({ steps, activeIndex, onSelectStep }: StepperBarProps) {
  const safeTotal = Math.max(steps.length, 1);
  const progressPct = Math.round(((activeIndex + 1) / safeTotal) * 100);

  return (
    <div className="flex flex-col gap-gutter-xs">
      <div className="h-1.5 w-full rounded-full bg-obsidian overflow-hidden">
        <div
          className="h-full bg-dark-primary transition-all duration-state-change"
          style={{ width: `${progressPct}%` }}
        />
      </div>
      <nav aria-label="Progress steps" className="flex overflow-x-auto items-center gap-gutter-sm pb-1">
        {steps.map((step, idx) => {
          const isCurrent = idx === activeIndex;
          const isCompleted = idx < activeIndex;
          return (
            <button
              key={step.id}
              type="button"
              onClick={() => onSelectStep?.(idx)}
              disabled={!onSelectStep}
              aria-current={isCurrent ? 'step' : undefined}
              className={cn(
                'shrink-0 rounded-full px-3 py-1 font-label text-label-sm transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red',
                isCurrent
                  ? 'bg-dark-primary text-dark-on-primary'
                  : isCompleted
                    ? 'border border-accent-red/50 bg-obsidian text-cloud'
                    : 'border border-slate bg-obsidian text-muted hover:text-cloud',
              )}
            >
              <span className="tabular-nums mr-1">{idx + 1}.</span>
              <span>{step.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export interface AccordionItem {
  id: string;
  title: string;
  content: ReactNode;
}

export function AccordionGroup({ items }: { items: ReadonlyArray<AccordionItem> }) {
  return (
    <div className="rounded-md bg-carbon border border-slate divide-y divide-slate">
      {items.map((item) => (
        <details key={item.id} className="group">
          <summary className="flex items-center justify-between gap-gutter-md p-gutter-lg cursor-pointer list-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red">
            <span className="font-title text-title-md text-cloud">{item.title}</span>
            <ChevronDown
              className="w-5 h-5 text-muted group-open:rotate-180 group-open:text-accent-red transition-transform duration-state-change shrink-0"
              aria-hidden="true"
            />
          </summary>
          <div className="px-gutter-lg pb-gutter-lg font-body text-body-md text-muted">{item.content}</div>
        </details>
      ))}
    </div>
  );
}

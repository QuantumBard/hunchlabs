import type { ReactNode } from 'react';
import { Check, AlertCircle, Lock } from 'lucide-react';
import { cn } from './utils.js';

export type WizardStepState = 'complete' | 'current' | 'upcoming' | 'error' | 'locked';

export interface WizardStep {
  id: string;
  label: string;
  /** Short helper under the label (e.g. "3 tiers"). */
  summary?: string | undefined;
  state: WizardStepState;
}

export interface WizardStepsProps {
  steps: ReadonlyArray<WizardStep>;
  /** When set, completed/error steps become buttons. Locked and upcoming steps never are. */
  onSelect?: ((id: string) => void) | undefined;
  ariaLabel?: string | undefined;
  orientation?: 'horizontal' | 'vertical';
  className?: string | undefined;
}

const STATE_CLASSES: Record<WizardStepState, string> = {
  complete: 'border-accent-red/50 bg-obsidian text-cloud',
  current: 'border-dark-primary bg-dark-primary text-dark-on-primary',
  upcoming: 'border-slate bg-obsidian text-muted',
  error: 'border-error bg-primary-container text-on-primary-container',
  locked: 'border-slate bg-obsidian text-muted opacity-60',
};

const STATE_TEXT: Record<WizardStepState, string> = {
  complete: 'completed',
  current: 'current step',
  upcoming: 'not started',
  error: 'needs attention',
  locked: 'locked',
};

function StepIcon({ state, index }: { state: WizardStepState; index: number }) {
  if (state === 'complete') return <Check className="h-3.5 w-3.5" aria-hidden="true" />;
  if (state === 'error') return <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />;
  if (state === 'locked') return <Lock className="h-3.5 w-3.5" aria-hidden="true" />;
  return <span className="tabular-nums">{index + 1}</span>;
}

/** Ordered step list for multi-step flows (KYB onboarding, batch wizard, checkout). */
export function WizardSteps({ steps, onSelect, ariaLabel = 'Steps', orientation = 'horizontal', className }: WizardStepsProps) {
  return (
    <nav aria-label={ariaLabel} className={className}>
      <ol className={cn('flex gap-gutter-sm', orientation === 'horizontal' ? 'overflow-x-auto pb-1' : 'flex-col')}>
        {steps.map((step, index) => {
          const selectable = Boolean(onSelect) && (step.state === 'complete' || step.state === 'error');
          const content = (
            <>
              <span
                className={cn(
                  'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-label text-label-sm',
                  STATE_CLASSES[step.state],
                )}
              >
                <StepIcon state={step.state} index={index} />
              </span>
              <span className="flex flex-col text-left">
                <span className={cn('font-label text-label-lg', step.state === 'current' ? 'text-cloud' : 'text-muted')}>
                  {step.label}
                </span>
                {step.summary ? <span className="font-label text-label-sm text-muted">{step.summary}</span> : null}
              </span>
              <span className="sr-only">({STATE_TEXT[step.state]})</span>
            </>
          );
          return (
            <li key={step.id} className="shrink-0" aria-current={step.state === 'current' ? 'step' : undefined} data-state={step.state}>
              {selectable ? (
                <button
                  type="button"
                  onClick={() => onSelect?.(step.id)}
                  className="flex items-center gap-gutter-sm rounded-sm px-1 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red"
                >
                  {content}
                </button>
              ) : (
                <div className="flex items-center gap-gutter-sm px-1 py-1">{content}</div>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export interface WizardFrameProps {
  title: string;
  description?: ReactNode;
  steps: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string | undefined;
}

/** Layout shell: steps on top, the current step's body, a sticky footer for Back / Continue. */
export function WizardFrame({ title, description, steps, footer, children, className }: WizardFrameProps) {
  return (
    <section className={cn('flex flex-col gap-gutter-lg', className)} aria-label={title}>
      <header className="flex flex-col gap-gutter-sm">
        <h2 className="font-headline text-headline-md text-cloud">{title}</h2>
        {description ? <div className="font-body text-body-md text-muted">{description}</div> : null}
        {steps}
      </header>
      <div className="flex flex-col gap-gutter-lg">{children}</div>
      {footer ? (
        <footer className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-gutter-sm border-t border-slate bg-obsidian/95 py-gutter-md backdrop-blur">
          {footer}
        </footer>
      ) : null}
    </section>
  );
}

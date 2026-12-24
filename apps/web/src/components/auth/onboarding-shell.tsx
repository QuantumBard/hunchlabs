'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { BrandMark, Card, StepperBar, ThemeToggle, type StepItem } from '@hunchlabs/ui';

export interface OnboardingShellProps {
  steps?: ReadonlyArray<StepItem> | undefined;
  activeIndex?: number | undefined;
  statusLabel?: string | undefined;
  children: ReactNode;
}

/** Full-page setup layout shared by `/onboarding` and `/onboarding/consent`. */
export function OnboardingShell({ steps, activeIndex = 0, statusLabel, children }: OnboardingShellProps) {
  return (
    <div className="min-h-screen flex flex-col justify-between bg-obsidian text-cloud">
      <header className="border-b border-slate bg-carbon/60 px-gutter-md md:px-gutter-xl py-gutter-md">
        <div className="max-w-3xl mx-auto flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-md">
            <Link href="/" className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red">
              <BrandMark label="HunchLabs Setup" />
            </Link>
            <div className="flex items-center gap-gutter-sm">
              {statusLabel ? <span className="font-label text-label-sm text-muted">{statusLabel}</span> : null}
              <ThemeToggle compact />
            </div>
          </div>
          {steps && steps.length > 1 ? <StepperBar steps={steps} activeIndex={activeIndex} /> : null}
        </div>
      </header>

      <main className="flex-1 px-gutter-md md:px-gutter-xl py-gutter-xl flex items-start justify-center">
        <Card variant="elevated" redEdge className="w-full max-w-2xl p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-lg">
          {children}
        </Card>
      </main>

      <footer className="px-gutter-md md:px-gutter-xl py-gutter-md flex flex-wrap items-center justify-center gap-gutter-md font-label text-label-sm text-muted">
        <Link href="/legal#terms" className="hover:text-cloud">
          Terms
        </Link>
        <Link href="/legal#privacy" className="hover:text-cloud">
          Privacy
        </Link>
        <Link href="/faq" className="hover:text-cloud">
          Help
        </Link>
      </footer>
    </div>
  );
}

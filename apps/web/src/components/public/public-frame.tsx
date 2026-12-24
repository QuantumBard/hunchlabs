import type { ReactNode } from 'react';
import Link from 'next/link';
import { BrandMark } from '@hunchlabs/ui';

export const CTA_CLASSES =
  'inline-flex min-h-[48px] items-center justify-center gap-gutter-xs rounded-full border border-transparent bg-dark-primary px-gutter-xl py-3 font-label text-label-lg text-dark-on-primary transition-all hover:-translate-y-0.5 hover:bg-signal-red focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red';

/**
 * Maker-first frame for public batch, brand and product pages (Plan 03 §3.3): the maker's brand
 * leads; HunchLabs appears as "Pre-orders on HunchLabs". No session-dependent markup, so pages stay
 * cacheable (ISR).
 */
export function PublicFrame({ maker, children }: { maker: { name: string; href: string; logoUrl?: string | null }; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-obsidian text-cloud">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-full focus:bg-dark-primary focus:px-gutter-md focus:py-2 font-label text-label-lg focus:text-dark-on-primary"
      >
        Skip to content
      </a>
      <header className="border-b border-slate bg-carbon px-gutter-md py-3">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-gutter-sm">
          <Link href={maker.href} className="flex items-center gap-gutter-sm">
            {maker.logoUrl ? <img src={maker.logoUrl} alt="" className="h-8 w-8 rounded-full object-cover" /> : null}
            <span className="font-title text-title-md text-cloud">{maker.name}</span>
          </Link>
          <Link href="/how-it-works" className="flex items-center gap-gutter-xs font-label text-label-sm text-muted hover:text-cloud">
            Pre-orders on <BrandMark compact />
          </Link>
        </div>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-gutter-xl px-gutter-md py-gutter-lg">
        {children}
      </main>
      <footer className="border-t border-slate px-gutter-md py-gutter-md">
        <div className="mx-auto flex max-w-5xl flex-wrap gap-gutter-md font-label text-label-sm text-muted">
          <Link href="/how-it-works" className="hover:text-cloud">
            How pre-orders work
          </Link>
          <Link href="/methodology" className="hover:text-cloud">
            How refunds work
          </Link>
          <Link href="/legal" className="hover:text-cloud">
            Terms and policies
          </Link>
          <Link href="/legal#grievance" className="hover:text-cloud">
            HunchLabs grievance officer
          </Link>
        </div>
      </footer>
    </div>
  );
}

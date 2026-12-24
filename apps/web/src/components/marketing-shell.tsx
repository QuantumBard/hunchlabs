import type { ReactNode } from 'react';
import Link from 'next/link';
import { BrandMark } from '@hunchlabs/ui';

import { MarketingHeader, type MarketingNavItem } from '@/app/(marketing)/_components/marketing-header';
import { COPY } from '@/app/(marketing)/_lib/site';

/** Primary navigation (Plan 03 §13 #1, #7). */
export const MARKETING_NAV_ITEMS: ReadonlyArray<MarketingNavItem> = [
  { href: '/how-it-works', label: 'How it works' },
  { href: '/use-cases', label: 'Categories' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/methodology', label: 'How refunds work' },
  { href: '/examples', label: 'Sample batch' },
  { href: '/for-buyers', label: 'For buyers' },
];

const FOOTER_COLUMNS: ReadonlyArray<{ heading: string; links: ReadonlyArray<MarketingNavItem> }> = [
  {
    heading: 'For makers',
    links: [
      { href: '/how-it-works', label: 'How it works' },
      { href: '/use-cases', label: 'Categories' },
      { href: '/pricing', label: 'Pricing' },
      { href: '/examples', label: 'Sample batch page' },
      { href: '/waitlist', label: 'Join the waitlist' },
    ],
  },
  {
    heading: 'For buyers',
    links: [
      { href: '/for-buyers', label: 'How pre-orders work' },
      { href: '/methodology', label: 'How refunds work' },
      { href: '/waitlist?role=buyer', label: 'Get first-batch alerts' },
      { href: '/faq', label: 'FAQ' },
    ],
  },
  {
    heading: 'Company',
    links: [
      { href: '/legal', label: 'Terms & policies' },
      { href: '/legal#privacy', label: 'Privacy' },
      { href: '/legal#grievance', label: 'Grievance officer' },
      { href: '/auth/signin', label: 'Sign in' },
    ],
  },
];

/**
 * Public site chrome (server component). Only the header's menu toggle and active-link state run
 * on the client (`MarketingHeader`).
 */
export function MarketingShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-obsidian text-cloud relative overflow-x-clip">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-full focus:bg-dark-primary focus:text-dark-on-primary focus:px-gutter-md focus:py-2 font-label text-label-lg"
      >
        Skip to content
      </a>

      <MarketingHeader items={MARKETING_NAV_ITEMS} />

      <main id="main" className="flex-1">
        {children}
      </main>

      <footer className="border-t border-slate bg-obsidian py-section-sm px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 md:grid-cols-12 gap-gutter-xl pb-gutter-xl border-b border-slate">
          <div className="md:col-span-5 flex flex-col gap-gutter-sm">
            <BrandMark />
            <p className="font-body text-body-md text-muted max-w-sm">
              All-or-nothing pre-orders for Indian makers. {COPY.heroH1}
            </p>
            <p className="font-label text-label-sm text-muted max-w-sm">{COPY.refundGeneric}</p>
          </div>
          <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-gutter-lg">
            {FOOTER_COLUMNS.map((column) => (
              <div key={column.heading} className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-cloud">{column.heading}</span>
                {column.links.map((link) => (
                  <Link key={link.href} href={link.href} className="font-body text-body-md text-muted hover:text-cloud">
                    {link.label}
                  </Link>
                ))}
              </div>
            ))}
          </div>
        </div>
        <div className="max-w-[1440px] mx-auto pt-gutter-lg flex flex-col sm:flex-row items-center justify-between gap-gutter-sm">
          <span className="font-label text-label-sm text-muted">
            © {new Date().getFullYear()} HunchLabs · Built for Indian makers launching their first batch
          </span>
          <Link href="/legal#grievance" className="font-label text-label-sm text-muted hover:text-cloud">
            Grievance officer &amp; contact details
          </Link>
        </div>
      </footer>
    </div>
  );
}

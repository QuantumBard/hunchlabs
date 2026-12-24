'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import { BrandMark, ThemeToggle } from '@hunchlabs/ui';

export interface MarketingNavItem {
  href: string;
  label: string;
}

/**
 * Header client island: active-link highlight and the mobile menu toggle. Everything else in the
 * marketing shell is server-rendered.
 */
export function MarketingHeader({ items }: { items: ReadonlyArray<MarketingNavItem> }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 px-gutter-md md:px-gutter-lg pt-gutter-md">
      <nav
        aria-label="Primary navigation"
        className="max-w-[1440px] mx-auto rounded-full bg-carbon/80 backdrop-blur-md border border-slate px-gutter-md md:px-gutter-lg py-2.5 flex items-center justify-between gap-gutter-md"
      >
        <Link
          href="/"
          aria-label="HunchLabs home"
          className="inline-flex items-center gap-gutter-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red rounded-full pr-2"
        >
          <BrandMark />
        </Link>

        <div className="hidden lg:flex items-center gap-gutter-lg">
          {items.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={
                  active
                    ? 'font-label text-label-lg text-cloud border-b-2 border-signal-red pb-0.5'
                    : 'font-label text-label-lg text-muted hover:text-cloud transition-colors duration-state-change'
                }
              >
                {item.label}
              </Link>
            );
          })}
        </div>

        <div className="flex items-center gap-gutter-sm">
          <ThemeToggle compact />
          <Link
            href="/auth/signin"
            className="hidden sm:inline-flex items-center justify-center rounded-full px-gutter-md py-2 font-label text-label-lg text-muted hover:text-cloud transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red"
          >
            Sign in
          </Link>
          <Link
            href="/waitlist"
            className="hidden sm:inline-flex items-center justify-center gap-gutter-sm rounded-full bg-dark-primary text-dark-on-primary px-gutter-lg py-2.5 font-label text-label-lg transition-transform duration-state-change ease-state-change hover:bg-signal-red hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red"
          >
            Join the waitlist
          </Link>

          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-drawer"
            onClick={() => setMobileOpen((open) => !open)}
            className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-full border border-slate bg-carbon text-cloud hover:border-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red"
          >
            {mobileOpen ? <X className="w-5 h-5" aria-hidden="true" /> : <Menu className="w-5 h-5" aria-hidden="true" />}
          </button>
        </div>
      </nav>

      {mobileOpen ? (
        <div
          id="mobile-nav-drawer"
          className="lg:hidden max-w-[1440px] mx-auto mt-gutter-sm rounded-md bg-carbon/95 backdrop-blur-md border border-slate p-gutter-md"
        >
          <div className="flex flex-col gap-gutter-sm">
            {items.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={
                    active
                      ? 'px-gutter-sm py-2 font-label text-label-lg text-accent-red'
                      : 'px-gutter-sm py-2 font-label text-label-lg text-cloud hover:text-accent-red'
                  }
                >
                  {item.label}
                </Link>
              );
            })}
            <Link
              href="/auth/signin"
              onClick={() => setMobileOpen(false)}
              className="px-gutter-sm py-2 font-label text-label-lg text-muted hover:text-cloud"
            >
              Sign in
            </Link>
            <Link
              href="/waitlist"
              onClick={() => setMobileOpen(false)}
              className="mt-gutter-xs inline-flex items-center justify-center rounded-full bg-dark-primary text-dark-on-primary px-gutter-lg py-2.5 font-label text-label-lg hover:bg-signal-red"
            >
              Join the waitlist
            </Link>
          </div>
        </div>
      ) : null}
    </header>
  );
}

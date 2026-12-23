'use client';

import type { ReactNode } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import { BrandMark, ThemeToggle } from '@hunchlabs/ui';

const NAV_ITEMS = [
  { href: '/how-it-works', label: 'How it works' },
  { href: '/use-cases', label: 'Categories' },
  { href: '/pricing', label: 'Batch Pricing' },
  { href: '/methodology', label: 'Batch Capital' },
  { href: '/examples', label: 'Sample batch' },
];

export function MarketingShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-obsidian text-cloud relative overflow-x-clip">
      <header className="sticky top-0 z-50 px-gutter-md md:px-gutter-lg pt-gutter-md">
        <nav
          aria-label="Primary navigation"
          className="max-w-[1440px] mx-auto rounded-full bg-carbon/80 backdrop-blur-md border border-slate px-gutter-md md:px-gutter-lg py-2.5 flex items-center justify-between gap-gutter-md"
        >
          <Link
            href="/"
            className="inline-flex items-center gap-gutter-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red rounded-full pr-2"
          >
            <BrandMark />
          </Link>

          <div className="hidden lg:flex items-center gap-gutter-lg">
            {NAV_ITEMS.map((item) => {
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
              href="/studies"
              className="hidden xl:inline-flex items-center justify-center rounded-full px-gutter-md py-2 font-label text-label-sm text-muted hover:text-cloud transition-colors duration-state-change"
            >
              Buyer Pre-orders
            </Link>
            <Link
              href="/auth/signin"
              className="hidden sm:inline-flex items-center justify-center rounded-full px-gutter-md py-2 font-label text-label-lg text-muted hover:text-cloud transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red"
            >
              Sign in
            </Link>
            <Link
              href="/workspace"
              className="hidden sm:inline-flex items-center justify-center gap-gutter-sm rounded-full bg-dark-primary text-dark-on-primary px-gutter-lg py-2.5 font-label text-label-lg transition-transform duration-state-change ease-state-change hover:bg-signal-red hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red"
            >
              Set up pre-order
            </Link>

            <button
              type="button"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileOpen}
              aria-controls="mobile-nav-drawer"
              onClick={() => setMobileOpen((v) => !v)}
              className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-full border border-slate bg-carbon text-cloud hover:border-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red"
            >
              {mobileOpen ? (
                <X className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Menu className="w-5 h-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </nav>

        {mobileOpen ? (
          <div
            id="mobile-nav-drawer"
            className="lg:hidden max-w-[1440px] mx-auto mt-gutter-sm rounded-md bg-carbon/95 backdrop-blur-md border border-slate p-gutter-md"
          >
            <div className="flex flex-col gap-gutter-sm">
              {NAV_ITEMS.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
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
                href="/studies"
                onClick={() => setMobileOpen(false)}
                className="px-gutter-sm py-2 font-label text-label-lg text-muted hover:text-cloud"
              >
                Buyer Pre-orders
              </Link>
              <Link
                href="/auth/signin"
                onClick={() => setMobileOpen(false)}
                className="px-gutter-sm py-2 font-label text-label-lg text-muted hover:text-cloud"
              >
                Sign in
              </Link>
              <Link
                href="/workspace"
                onClick={() => setMobileOpen(false)}
                className="mt-gutter-xs inline-flex items-center justify-center rounded-full bg-dark-primary text-dark-on-primary px-gutter-lg py-2.5 font-label text-label-lg hover:bg-signal-red"
              >
                Set up pre-order
              </Link>
            </div>
          </div>
        ) : null}
      </header>

      <main id="top" className="flex-1">
        {children}
      </main>

      <footer className="border-t border-slate bg-obsidian py-section-sm px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 md:grid-cols-12 gap-gutter-xl pb-gutter-xl border-b border-slate">
          <div className="md:col-span-5 flex flex-col gap-gutter-sm">
            <BrandMark />
            <p className="font-body text-body-md text-muted max-w-sm">
              Set up pre-order values for whole-order dispatch so every seller secures Assured Batch
              Capital before starting their first batch of product.
            </p>
            <p className="font-label text-label-sm text-muted">
              Whole-order escrow &amp; Secured Batch Capital — built for first-batch sellers.
            </p>
          </div>
          <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-gutter-lg">
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-cloud">Platform</span>
              <Link href="/how-it-works" className="font-body text-body-md text-muted hover:text-cloud">
                How it works
              </Link>
              <Link href="/use-cases" className="font-body text-body-md text-muted hover:text-cloud">
                Categories
              </Link>
              <Link href="/pricing" className="font-body text-body-md text-muted hover:text-cloud">
                Batch Pricing (INR)
              </Link>
              <Link href="/examples" className="font-body text-body-md text-muted hover:text-cloud">
                Sample batch ledger
              </Link>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-cloud">Protection &amp; Flows</span>
              <Link href="/methodology" className="font-body text-body-md text-muted hover:text-cloud">
                Batch Capital Model
              </Link>
              <Link href="/faq" className="font-body text-body-md text-muted hover:text-cloud">
                FAQ &amp; Contact
              </Link>
              <Link href="/legal" className="font-body text-body-md text-muted hover:text-cloud">
                Terms &amp; Dispatch Policy
              </Link>
              <Link href="/studies" className="font-body text-body-md text-muted hover:text-cloud">
                Buyer Pre-order Portal
              </Link>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-cloud">System</span>
              <Link href="/workspace" className="font-body text-body-md text-muted hover:text-cloud">
                Seller Workspace
              </Link>
              <Link href="/design-system" className="font-body text-body-md text-muted hover:text-cloud">
                Design System
              </Link>
              <Link href="/states" className="font-body text-body-md text-muted hover:text-cloud">
                State Library
              </Link>
            </div>
          </div>
        </div>
        <div className="max-w-[1440px] mx-auto pt-gutter-lg flex flex-col sm:flex-row items-center justify-between gap-gutter-sm">
          <span className="font-label text-label-sm text-muted">
            © 2026 HunchLabs · Built for Indian sellers launching their first batch
          </span>
          <span className="font-label text-label-sm text-muted">
            Obsidian + Signal Red · WCAG 2.2 AA
          </span>
        </div>
      </footer>
    </div>
  );
}

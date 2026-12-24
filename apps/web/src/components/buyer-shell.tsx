'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BrandMark, ThemeToggle } from '@hunchlabs/ui';
import { useMe } from '@/hooks/use-me';

const LINKS = [
  { href: '/orders', label: 'My pre-orders' },
  { href: '/account', label: 'Account' },
];

/** Buyer area frame (replaces the research-era respondent shell). */
export function BuyerShell({ title, children }: { title?: string; children: ReactNode }) {
  const pathname = usePathname() ?? '/orders';
  const { me } = useMe();
  const hasWorkspace = (me?.memberships.length ?? 0) > 0;

  return (
    <div className="flex min-h-screen flex-col bg-obsidian text-cloud">
      <header className="sticky top-0 z-40 border-b border-slate bg-carbon px-gutter-md py-3">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-gutter-sm">
          <Link href="/" aria-label="HunchLabs home">
            <BrandMark compact />
          </Link>
          <div className="flex items-center gap-gutter-xs">
            {hasWorkspace ? (
              <Link href="/workspace" className="rounded-full border border-slate bg-obsidian px-3 py-1 font-label text-label-sm text-cloud transition-colors hover:border-accent-red">
                Maker workspace
              </Link>
            ) : null}
            <ThemeToggle compact />
          </div>
        </div>
        <nav aria-label="Buyer navigation" className="mx-auto flex max-w-3xl items-center gap-gutter-xs overflow-x-auto pt-gutter-sm">
          {LINKS.map((item) => {
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={
                  active
                    ? 'whitespace-nowrap rounded-full bg-dark-primary px-3 py-1.5 font-label text-label-sm text-dark-on-primary'
                    : 'whitespace-nowrap rounded-full px-3 py-1.5 font-label text-label-sm text-muted hover:text-cloud'
                }
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-gutter-lg px-gutter-md py-gutter-lg">
        {title ? <h1 className="font-headline text-headline-md text-cloud">{title}</h1> : null}
        {children}
      </main>
      <footer className="border-t border-slate px-gutter-md py-gutter-md">
        <div className="mx-auto flex max-w-3xl flex-wrap gap-gutter-md font-label text-label-sm text-muted">
          <Link href="/legal#payments" className="hover:text-cloud">
            Payments and refunds
          </Link>
          <Link href="/legal#grievance" className="hover:text-cloud">
            Grievance officer
          </Link>
          <Link href="/faq" className="hover:text-cloud">
            Help
          </Link>
        </div>
      </footer>
    </div>
  );
}

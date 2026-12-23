'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { BrandMark, DemoDataBadge, ThemeToggle } from '@hunchlabs/ui';
import { useWorkspace } from '@/hooks/use-workspace';

const LINKS = [
  { href: '/studies', label: 'Pre-orders' },
  { href: '/rewards', label: 'Escrow & Dispatch' },
  { href: '/profile', label: 'Terms & Profile' },
];

export function RespondentShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { snapshot, isOffline, switchAccountType } = useWorkspace();
  const hasSellerAccount = Boolean(snapshot.session.hasSellerAccount);

  return (
    <div className="min-h-screen flex flex-col bg-obsidian text-cloud">
      <header className="sticky top-0 z-40 border-b border-slate bg-carbon px-gutter-md py-3">
        <div className="max-w-xl mx-auto flex flex-wrap items-center justify-between gap-gutter-sm">
          <Link href="/" aria-label="HunchLabs Home">
            <BrandMark compact tag="Buyer" />
          </Link>
          <div className="flex items-center gap-gutter-xs">
            {hasSellerAccount ? (
              <button
                type="button"
                onClick={() => {
                  switchAccountType('SELLER');
                  router.push('/workspace');
                }}
                className="rounded-full border border-slate bg-obsidian px-3 py-1 font-label text-label-sm text-cloud hover:border-accent-red transition-colors"
              >
                Switch to Seller
              </button>
            ) : (
              <Link
                href="/onboarding?from=buyer"
                className="rounded-full border border-accent-red/60 bg-primary-container/40 px-3 py-1 font-label text-label-sm text-cloud hover:bg-signal-red transition-colors"
              >
                Become a Seller
              </Link>
            )}
            <DemoDataBadge label="Demo" />
            <ThemeToggle compact />
          </div>
        </div>
        <nav aria-label="Buyer navigation" className="max-w-xl mx-auto flex items-center gap-gutter-xs pt-gutter-sm overflow-x-auto">
          {LINKS.map((item) => {
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={
                  active
                    ? 'shrink-0 rounded-full bg-dark-primary text-dark-on-primary px-3.5 py-1.5 font-label text-label-sm'
                    : 'shrink-0 rounded-full border border-slate bg-obsidian px-3.5 py-1.5 font-label text-label-sm text-muted hover:text-cloud'
                }
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      {isOffline ? (
        <div
          role="status"
          className="bg-primary-container border-b border-error px-gutter-md py-2 text-center font-label text-label-sm text-on-primary-container"
        >
          Offline — pre-order selections preserved locally.
        </div>
      ) : null}

      <main className="flex-1 w-full max-w-xl mx-auto px-gutter-md py-gutter-lg flex flex-col gap-gutter-lg">
        {children}
      </main>

      <footer className="border-t border-slate px-gutter-md py-gutter-md text-center font-label text-label-sm text-muted">
        Escrow-protected whole-order batch ·{' '}
        <Link href="/legal#respondent-consent" className="text-accent-red underline">
          Buyer Protection &amp; Dispatch Terms
        </Link>
      </footer>
    </div>
  );
}

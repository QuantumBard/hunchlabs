import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { BrandMark } from '@hunchlabs/ui';

export const metadata: Metadata = {
  title: 'Checkout',
  robots: { index: false, follow: false },
};

/** Checkout frame: reachable signed out (phone OTP happens inline); never indexed. */
export default function CheckoutLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-obsidian text-cloud">
      <header className="border-b border-slate bg-carbon px-gutter-md py-3">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-gutter-sm">
          <Link href="/" aria-label="HunchLabs home">
            <BrandMark compact />
          </Link>
          <span className="font-label text-label-sm text-muted">Payments held by our RBI-regulated payment partner</span>
        </div>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-gutter-lg px-gutter-md py-gutter-lg">
        {children}
      </main>
      <footer className="border-t border-slate px-gutter-md py-gutter-md">
        <div className="mx-auto flex max-w-2xl flex-wrap gap-gutter-md font-label text-label-sm text-muted">
          <Link href="/methodology" className="hover:text-cloud">
            How refunds work
          </Link>
          <Link href="/legal" className="hover:text-cloud">
            Terms and policies
          </Link>
          <Link href="/legal#grievance" className="hover:text-cloud">
            Grievance officer
          </Link>
        </div>
      </footer>
    </div>
  );
}

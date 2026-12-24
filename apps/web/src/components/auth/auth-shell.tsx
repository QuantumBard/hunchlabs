'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BrandMark, ThemeToggle } from '@hunchlabs/ui';
import { AuthProductCarousel } from './auth-product-carousel';

export interface AuthShellProps {
  /** Which product slide to highlight first on initial mount. */
  initialSlide?: number | undefined;
  /** Route-specific right-column content (entry switcher + form card). */
  children: ReactNode;
}

function resolveInitialSlide(pathname: string | null): number {
  if (!pathname) return 0;
  if (pathname.startsWith('/auth/signup')) return 1;
  if (pathname.startsWith('/auth/invite')) return 3;
  if (
    pathname.startsWith('/auth/verify') ||
    pathname.startsWith('/auth/recover') ||
    pathname.startsWith('/auth/reset') ||
    pathname.startsWith('/auth/step-up')
  ) {
    return 4;
  }
  return 0;
}

export function AuthShell({ initialSlide, children }: AuthShellProps) {
  const pathname = usePathname();
  const startingSlide = initialSlide ?? resolveInitialSlide(pathname);

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 lg:grid-rows-[auto_1fr_auto] bg-obsidian auth-halo">
      {/* Right Header (Top on mobile & desktop right column) */}
      <header className="order-1 lg:order-none lg:col-span-5 lg:col-start-8 lg:row-start-1 px-gutter-md md:px-gutter-xl pt-gutter-lg pb-gutter-sm flex items-center justify-between gap-gutter-md">
        <Link
          href="/"
          className="inline-flex items-center gap-gutter-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red rounded-full pr-2"
        >
          <BrandMark />
        </Link>
        <div className="flex items-center gap-gutter-sm md:gap-gutter-md">
          <ThemeToggle compact />
          <Link
            href="/how-it-works"
            className="hidden sm:inline-block font-label text-label-sm text-muted hover:text-cloud transition-colors"
          >
            How it works
          </Link>
          <Link
            href="/"
            className="font-label text-label-sm text-muted hover:text-cloud transition-colors"
          >
            Back to home
          </Link>
        </div>
      </header>

      {/* Section 1: Full-Height Left Product Carousel (top-to-bottom on desktop) */}
      <aside className="order-3 lg:order-none lg:col-span-7 lg:col-start-1 lg:row-start-1 lg:row-span-3 px-gutter-md md:px-gutter-xl pb-gutter-lg lg:p-0 lg:border-r lg:border-slate lg:bg-gradient-to-b lg:from-carbon lg:via-carbon lg:to-obsidian lg:flex lg:flex-col">
        <div className="lg:sticky lg:top-0 lg:min-h-screen lg:flex-1 flex flex-col">
          <AuthProductCarousel initialSlide={startingSlide} />
        </div>
      </aside>

      {/* Section 2: Dedicated Auth Form Content (Right Column) */}
      <main className="order-2 lg:order-none lg:col-span-5 lg:col-start-8 lg:row-start-2 flex flex-col justify-center px-gutter-md md:px-gutter-xl py-gutter-md lg:py-gutter-lg">
        <div className="w-full max-w-md mx-auto flex flex-col gap-gutter-md">{children}</div>
      </main>

      {/* Right Footer */}
      <footer className="order-4 lg:order-none lg:col-span-5 lg:col-start-8 lg:row-start-3 px-gutter-md md:px-gutter-xl pt-gutter-sm pb-gutter-lg flex flex-col sm:flex-row items-center justify-between gap-gutter-sm text-center font-label text-label-sm text-muted">
        <span>Secure one-time-code sign-in · HunchLabs will never ask you for your code</span>
        <div className="flex items-center gap-gutter-md">
          <Link href="/legal#terms" className="hover:text-cloud">
            Terms
          </Link>
          <Link href="/legal#privacy" className="hover:text-cloud">
            Privacy
          </Link>
          <Link href="/faq" className="hover:text-cloud">
            Help
          </Link>
        </div>
      </footer>
    </div>
  );
}

'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BrandMark, Button, StatePanel, ThemeToggle } from '@hunchlabs/ui';
import { signInHref } from '@/lib/session/post-auth-router';
import { useSession } from '@/lib/session/use-session';

const NAV = [
  { href: '/account', label: 'Profile' },
  { href: '/account/security', label: 'Security' },
  { href: '/account/privacy', label: 'Privacy' },
] as const;

function isActive(pathname: string, href: string): boolean {
  if (href === '/account') return pathname === '/account';
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** `/account/*` (Plan 01 §4.4, §8.2). The middleware already redirects signed-out visitors. */
export default function AccountLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/account';
  const session = useSession();

  return (
    <div className="min-h-screen bg-obsidian text-cloud flex flex-col">
      <header className="border-b border-slate bg-carbon/60 px-gutter-md md:px-gutter-xl pt-gutter-md">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-gutter-md">
          <Link href="/" className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red">
            <BrandMark tag="Account" />
          </Link>
          <div className="flex items-center gap-gutter-sm">
            <ThemeToggle compact />
            {session.status === 'authenticated' ? (
              <form method="post" action="/auth/signout">
                <input type="hidden" name="scope" value="local" />
                <Button type="submit" size="sm" variant="ghost">
                  Sign out
                </Button>
              </form>
            ) : null}
          </div>
        </div>
        <nav aria-label="Account sections" className="max-w-4xl mx-auto mt-gutter-md flex gap-gutter-xs overflow-x-auto">
          {NAV.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`shrink-0 px-gutter-md py-gutter-sm font-label text-label-lg border-b-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red ${
                  active ? 'border-accent-red text-cloud' : 'border-transparent text-muted hover:text-cloud'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="flex-1 px-gutter-md md:px-gutter-xl py-gutter-xl">
        <div className="max-w-4xl mx-auto flex flex-col gap-gutter-lg">
          {session.status === 'loading' ? (
            <StatePanel kind="loading" title="Loading your account" description="" />
          ) : session.status === 'unauthenticated' ? (
            <StatePanel
              kind="permission"
              title="Sign in to manage your account"
              description={
                session.configured
                  ? 'Your profile, security and privacy settings are available after you sign in.'
                  : 'Sign-in is not configured in this environment.'
              }
              actionLabel="Sign in"
              actionHref={signInHref({ redirect: pathname })}
            />
          ) : (
            children
          )}
        </div>
      </main>
    </div>
  );
}

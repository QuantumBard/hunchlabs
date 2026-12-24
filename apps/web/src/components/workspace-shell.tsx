'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BadgeCheck,
  Boxes,
  HelpCircle,
  LayoutDashboard,
  Lock,
  Menu,
  MessageSquareWarning,
  Package,
  Settings,
  ShoppingBag,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { BrandMark, ThemeToggle } from '@hunchlabs/ui';
import type { SellerPermission } from '@/components/seller/model/permissions';
import { useOptionalSellerOrg } from '@/hooks/use-seller-org';

export interface WorkspaceShellProps {
  pageTitle: string;
  headerActions?: ReactNode;
  children: ReactNode;
}

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  permission?: SellerPermission;
  match: (pathname: string) => boolean;
}

function navItems(basePath: string): NavItem[] {
  const under = (segment: string) => (pathname: string) => pathname.startsWith(`${basePath}/${segment}`);
  return [
    { href: basePath, label: 'Dashboard', icon: LayoutDashboard, match: (p) => p === basePath },
    { href: `${basePath}/onboarding`, label: 'Verification', icon: BadgeCheck, permission: 'seller_profile:read', match: under('onboarding') },
    { href: `${basePath}/products`, label: 'Products', icon: Package, permission: 'product:read', match: under('products') },
    { href: `${basePath}/batches`, label: 'Batches', icon: Boxes, permission: 'batch:read', match: under('batches') },
    { href: `${basePath}/grievances`, label: 'Buyer issues', icon: MessageSquareWarning, permission: 'grievance:respond', match: under('grievances') },
    { href: `${basePath}/finance`, label: 'Payouts', icon: Wallet, permission: 'finance:read', match: under('finance') },
    { href: `${basePath}/team`, label: 'Team', icon: Users, permission: 'member:read', match: under('team') },
    { href: `${basePath}/settings`, label: 'Settings', icon: Settings, match: under('settings') },
  ];
}

/**
 * Seller workspace frame (Plan 02 §12). Used by every page under `/workspace/[orgSlug]` (and by
 * `/workspace` itself, where there is no organisation yet). Props are stable for other modules.
 */
export function WorkspaceShell({ pageTitle, headerActions, children }: WorkspaceShellProps) {
  const org = useOptionalSellerOrg();
  const pathname = usePathname() ?? '/workspace';
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const items = org ? navItems(org.basePath) : [];
  const userName = org?.me.user?.name ?? org?.me.auth.email ?? org?.me.auth.phone ?? '';
  const initials =
    userName
      .split(/\s+/)
      .map((part) => part[0] ?? '')
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'HL';

  const sidebarBody = (
    <div className="flex h-full flex-col justify-between gap-gutter-lg">
      <div className="flex flex-col gap-gutter-lg">
        <div className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between px-2">
            <Link href="/" onClick={() => setSidebarOpen(false)}>
              <BrandMark tag="Makers" />
            </Link>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close workspace menu"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-slate bg-obsidian text-cloud lg:hidden"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          {org && org.memberships.length > 1 ? (
            <div>
              <label htmlFor="org-switcher" className="sr-only">
                Switch workspace
              </label>
              <select
                id="org-switcher"
                value={org.orgSlug}
                onChange={(event) => router.push(`/workspace/${event.target.value}`)}
                className="min-h-[40px] w-full rounded-sm border border-slate bg-obsidian px-3 py-2 font-label text-label-sm text-cloud focus:border-accent-red focus:ring-accent-red"
              >
                {org.memberships.map((membership) => (
                  <option key={membership.organisationId} value={membership.organisationSlug}>
                    {membership.organisationName}
                  </option>
                ))}
              </select>
            </div>
          ) : org ? (
            <p className="truncate px-2 font-label text-label-lg text-cloud">{org.organisationName}</p>
          ) : null}
        </div>

        {items.length > 0 ? (
          <nav aria-label="Workspace navigation" className="flex flex-col gap-1">
            {items.map((item) => {
              const Icon = item.icon;
              const allowed = !item.permission || org?.can(item.permission);
              const active = item.match(pathname);
              if (!allowed) {
                return (
                  <span
                    key={item.label}
                    title="Your role doesn't include this area"
                    className="flex cursor-not-allowed items-center justify-between rounded-sm px-3 py-2 font-label text-label-lg text-muted/60"
                  >
                    <span className="flex items-center gap-gutter-sm">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                );
              }
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  onClick={() => setSidebarOpen(false)}
                  aria-current={active ? 'page' : undefined}
                  className={
                    active
                      ? 'flex items-center gap-gutter-sm rounded-sm border border-slate bg-obsidian px-3 py-2 font-label text-label-lg text-cloud'
                      : 'flex items-center gap-gutter-sm rounded-sm px-3 py-2 font-label text-label-lg text-muted hover:bg-obsidian/60 hover:text-cloud'
                  }
                >
                  <Icon className={`h-4 w-4 ${active ? 'text-accent-red' : ''}`} aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        ) : null}
      </div>

      <div className="flex flex-col gap-gutter-sm border-t border-slate pt-gutter-md">
        <Link
          href="/orders"
          className="flex items-center justify-between rounded-sm border border-slate bg-obsidian px-3 py-2 font-label text-label-sm text-cloud transition-colors hover:border-accent-red"
        >
          <span className="flex items-center gap-gutter-sm">
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            My pre-orders
          </span>
          <span className="text-accent-red" aria-hidden="true">
            →
          </span>
        </Link>
        <Link href="/how-it-works" className="flex items-center gap-gutter-sm px-3 py-1.5 font-label text-label-sm text-muted hover:text-cloud">
          <HelpCircle className="h-4 w-4" aria-hidden="true" />
          <span>How batches work</span>
        </Link>
        {org ? (
          <Link
            href="/account"
            className="flex items-center gap-gutter-sm rounded-sm border border-slate bg-obsidian px-3 py-2 hover:border-muted"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-container font-label text-label-sm text-on-primary-container">
              {initials}
            </span>
            <span className="min-w-0">
              <span className="block truncate font-label text-label-sm text-cloud">{userName || 'Your account'}</span>
              <span className="block truncate font-label text-label-sm text-muted">{org.membership.role.toLowerCase()}</span>
            </span>
          </Link>
        ) : null}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-obsidian text-cloud">
      <aside className="sticky top-0 hidden max-h-screen min-h-screen flex-col overflow-y-auto border-r border-slate bg-carbon p-gutter-md lg:flex lg:w-64 lg:shrink-0">
        {sidebarBody}
      </aside>

      {sidebarOpen ? (
        <div
          className="fixed inset-0 z-50 flex bg-obsidian/80 backdrop-blur-sm lg:hidden"
          onClick={(event) => {
            if (event.target === event.currentTarget) setSidebarOpen(false);
          }}
        >
          <aside className="h-full w-72 max-w-[85vw] overflow-y-auto border-r border-slate bg-carbon p-gutter-md">{sidebarBody}</aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex flex-wrap items-center justify-between gap-gutter-md border-b border-slate bg-carbon/90 px-gutter-md py-3 backdrop-blur-md md:px-gutter-xl">
          <div className="flex min-w-0 items-center gap-gutter-sm">
            {items.length > 0 ? (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open workspace menu"
                className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-slate bg-obsidian text-cloud lg:hidden"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>
            ) : null}
            {org ? <span className="hidden truncate font-label text-label-sm text-muted sm:inline">{org.organisationName} /</span> : null}
            <h1 className="truncate font-label text-label-lg text-cloud">{pageTitle}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <ThemeToggle compact />
            {headerActions}
          </div>
        </header>
        <main id="main" className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-gutter-lg px-gutter-md py-gutter-lg md:px-gutter-xl">
          {children}
        </main>
      </div>
    </div>
  );
}

'use client';

import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  Folder,
  HelpCircle,
  LayoutDashboard,
  LayoutGrid,
  Lock,
  Megaphone,
  Menu,
  RotateCcw,
  Settings,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { PERMISSIONS } from '@hunchlabs/auth';
import type { OrganisationRole } from '@hunchlabs/contracts';
import { BrandMark, DemoDataBadge, ThemeToggle } from '@hunchlabs/ui';
import { useWorkspace } from '@/hooks/use-workspace';

export interface WorkspaceShellProps {
  pageTitle: string;
  headerActions?: ReactNode;
  children: ReactNode;
}

export function WorkspaceShell({ pageTitle, headerActions, children }: WorkspaceShellProps) {
  const params = useParams<{ orgSlug?: string }>();
  const pathname = usePathname();
  const router = useRouter();
  const { snapshot, hydrated, can, switchOrganisation, switchRole, switchAccountType, resetDemo, isOffline } =
    useWorkspace();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (
      hydrated &&
      snapshot.session.authenticated &&
      (!snapshot.session.onboardingCompleted || !snapshot.session.hasSellerAccount)
    ) {
      router.replace(
        snapshot.session.onboardingCompleted ? '/onboarding?from=buyer' : '/onboarding',
      );
    }
  }, [
    hydrated,
    router,
    snapshot.session.authenticated,
    snapshot.session.hasSellerAccount,
    snapshot.session.onboardingCompleted,
  ]);

  const activeOrg =
    snapshot.organisations.find(
      (o) => o.slug === params.orgSlug || o.id === snapshot.session.activeOrganisationId,
    ) ?? snapshot.organisations[0];
  const orgSlug = activeOrg?.slug ?? 'kora-foods-lab';
  const basePath = `/workspace/${orgSlug}`;
  const defaultCampaignId = snapshot.campaigns[0]?.id ?? '44444444-4444-4444-8444-111111111111';

  const navItems = [
    {
      href: basePath,
      label: 'Overview',
      icon: LayoutDashboard,
      locked: false,
      active: pathname === basePath,
    },
    {
      href: `${basePath}/projects`,
      label: 'Product SKUs',
      icon: Folder,
      locked: !can(PERMISSIONS.PROJECT_READ),
      active: pathname.startsWith(`${basePath}/projects`),
    },
    {
      href: `${basePath}/campaigns/${defaultCampaignId}/analytics`,
      label: 'Pre-order Batches',
      icon: Megaphone,
      locked: !can(PERMISSIONS.CAMPAIGN_READ),
      active: pathname.includes('/campaigns/'),
    },
    {
      href: `${basePath}/campaigns/${defaultCampaignId}/audience`,
      label: 'Dispatch Zones',
      icon: Users,
      locked: !can(PERMISSIONS.CAMPAIGN_WRITE),
      lockReason: 'Requires Owner, Admin, or Batch Manager role',
      active: pathname.endsWith('/audience'),
    },
    {
      href: `${basePath}/reports`,
      label: 'Batch Ledgers',
      icon: BarChart3,
      locked: !can(PERMISSIONS.REPORT_READ),
      active: pathname.startsWith(`${basePath}/reports`),
    },
    {
      href: '/use-cases',
      label: 'Templates',
      icon: LayoutGrid,
      locked: false,
      active: false,
    },
    {
      href: `${basePath}/billing`,
      label: 'Escrow & Credits',
      icon: Wallet,
      locked: !can(PERMISSIONS.BILLING_READ),
      lockReason: 'Requires Owner or Admin role',
      active: pathname.startsWith(`${basePath}/billing`),
    },
    {
      href: `${basePath}/team`,
      label: 'Team & Settings',
      icon: Settings,
      locked: !can(PERMISSIONS.PROJECT_READ),
      active: pathname.startsWith(`${basePath}/team`),
    },
  ];

  const initials = snapshot.session.name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const sidebarBody = (
    <div className="h-full flex flex-col justify-between gap-gutter-lg">
      <div className="flex flex-col gap-gutter-lg">
        <div className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between px-2">
            <Link href="/" onClick={() => setSidebarOpen(false)}>
              <BrandMark />
            </Link>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close workspace menu"
              className="lg:hidden w-8 h-8 rounded-full border border-slate bg-obsidian flex items-center justify-center text-cloud"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div>
            <label htmlFor="org-switcher" className="sr-only">
              Switch organisation
            </label>
            <select
              id="org-switcher"
              value={activeOrg?.id ?? ''}
              onChange={(e) => {
                const nextOrg = snapshot.organisations.find((o) => o.id === e.target.value);
                if (nextOrg) {
                  switchOrganisation(nextOrg.id);
                  router.push(`/workspace/${nextOrg.slug}`);
                }
              }}
              className="w-full min-h-[40px] rounded-sm bg-obsidian border border-slate text-cloud px-3 py-2 font-label text-label-sm focus:border-accent-red focus:ring-accent-red"
            >
              {snapshot.organisations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <nav aria-label="Workspace navigation" className="flex flex-col gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            if (item.locked) {
              return (
                <button
                  key={item.label}
                  type="button"
                  disabled
                  title={item.lockReason ?? 'Permission required'}
                  className="flex items-center justify-between rounded-sm px-3 py-2 font-label text-label-lg text-muted/60 cursor-not-allowed"
                >
                  <span className="flex items-center gap-gutter-sm">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              );
            }
            return (
              <Link
                key={item.label}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                aria-current={item.active ? 'page' : undefined}
                className={
                  item.active
                    ? 'flex items-center gap-gutter-sm rounded-sm bg-obsidian border border-slate px-3 py-2 font-label text-label-lg text-cloud'
                    : 'flex items-center gap-gutter-sm rounded-sm px-3 py-2 font-label text-label-lg text-muted hover:text-cloud hover:bg-obsidian/60'
                }
              >
                <Icon
                  className={`w-4 h-4 ${item.active ? 'text-accent-red' : ''}`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate pt-gutter-md flex flex-col gap-gutter-sm">
        <div className="flex flex-col gap-1 px-1">
          <label htmlFor="role-preview-select" className="font-label text-label-sm text-muted">
            Demo RBAC role preview
          </label>
          <select
            id="role-preview-select"
            value={snapshot.session.activeRole}
            onChange={(e) => switchRole(e.target.value as OrganisationRole)}
            className="min-h-[36px] rounded-sm bg-obsidian border border-slate text-cloud px-2.5 py-1 font-label text-label-sm"
          >
            <option value="OWNER">Owner (Full access)</option>
            <option value="ADMIN">Admin</option>
            <option value="RESEARCHER">Batch Manager</option>
            <option value="ANALYST">Ops Analyst (Ledgers + CSV)</option>
            <option value="VIEWER">Viewer (Read-only)</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => {
            switchAccountType('BUYER');
            router.push('/studies');
          }}
          className="flex items-center justify-between rounded-sm border border-slate bg-obsidian px-3 py-2 font-label text-label-sm text-cloud hover:border-accent-red transition-colors"
        >
          <span>Use Buyer account</span>
          <span className="text-accent-red">→</span>
        </button>

        <Link
          href="/methodology"
          className="flex items-center gap-gutter-sm px-3 py-1.5 font-label text-label-sm text-muted hover:text-cloud"
        >
          <HelpCircle className="w-4 h-4" aria-hidden="true" />
          <span>Help &amp; Batch Capital</span>
        </Link>

        <div className="flex items-center justify-between gap-gutter-sm px-3 py-2 rounded-sm bg-obsidian border border-slate">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <span className="w-7 h-7 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center font-label text-label-sm shrink-0">
              {initials}
            </span>
            <div className="min-w-0">
              <span className="block font-label text-label-sm text-cloud truncate">
                {snapshot.session.name}
              </span>
              <span className="block font-label text-label-sm text-muted truncate">
                {snapshot.session.activeRole}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={resetDemo}
            title="Reset demo workspace data"
            aria-label="Reset demo workspace data"
            className="text-muted hover:text-accent-red p-1"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-obsidian text-cloud">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 min-h-screen flex-col bg-carbon border-r border-slate p-gutter-md sticky top-0 max-h-screen overflow-y-auto">
        {sidebarBody}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {sidebarOpen ? (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-obsidian/80 backdrop-blur-sm flex"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSidebarOpen(false);
          }}
        >
          <aside className="w-72 max-w-[85vw] h-full bg-carbon border-r border-slate p-gutter-md overflow-y-auto">
            {sidebarBody}
          </aside>
        </div>
      ) : null}

      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-40 border-b border-slate bg-carbon/90 backdrop-blur-md px-gutter-md md:px-gutter-xl py-3 flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open workspace menu"
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-sm border border-slate bg-obsidian text-cloud"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <span className="font-label text-label-sm text-muted truncate hidden sm:inline">
              {activeOrg?.name} /
            </span>
            <span className="font-label text-label-lg text-cloud truncate">{pageTitle}</span>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            {snapshot.isIllustrativeDemo ? <DemoDataBadge label="Demo Data" /> : null}
            <ThemeToggle compact />
            {headerActions}
          </div>
        </header>

        {isOffline ? (
          <div
            role="status"
            className="bg-primary-container border-b border-error px-gutter-md md:px-gutter-xl py-2 font-label text-label-sm text-on-primary-container"
          >
            Offline mode detected — changes are saved locally in your browser.
          </div>
        ) : null}

        <main className="flex-1 p-gutter-md md:p-gutter-xl max-w-[1440px] w-full mx-auto flex flex-col gap-gutter-xl">
          {children}
        </main>
      </div>
    </div>
  );
}

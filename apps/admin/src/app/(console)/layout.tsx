import { Badge, BrandMark } from '@hunchlabs/ui';
import type { ReactNode } from 'react';

import { SignOutButton } from '@/components/auth-shell';
import { ConsoleNav } from '@/components/console-nav';
import { IdleWatcher } from '@/components/idle-watcher';
import { requireStaff } from '@/lib/auth/session';
import { serverEnv } from '@/lib/env';
import { formatDateTime } from '@/lib/format';
import { visibleNav } from '@/lib/nav';

export const dynamic = 'force-dynamic';

export default async function ConsoleLayout({ children }: { children: ReactNode }) {
  const { staff } = await requireStaff();
  const env = serverEnv();
  const endsAt = staff.sessionStartedAtSec === null ? null : new Date((staff.sessionStartedAtSec + env.staffSessionMaxAgeSec) * 1000);
  return (
    <div className="grid min-h-screen grid-cols-1 lg:grid-cols-[248px_1fr]">
      <aside className="flex flex-col gap-gutter-lg border-b border-slate bg-obsidian p-gutter-lg lg:border-b-0 lg:border-r">
        <BrandMark tag="Admin" />
        <ConsoleNav items={visibleNav(staff.permissions)} />
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-slate px-gutter-lg py-gutter-sm">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <span className="text-body-md text-cloud">{staff.email}</span>
            {staff.roles.map((role) => (
              <Badge key={role} tone={role === 'SUPER_ADMIN' ? 'primary' : 'neutral'}>
                {role}
              </Badge>
            ))}
          </div>
          <div className="flex items-center gap-gutter-md">
            <span className="font-label text-label-sm text-muted">Session ends {formatDateTime(endsAt)} · signs out after 60 min idle</span>
            <SignOutButton />
          </div>
        </header>
        <main className="flex flex-col gap-gutter-lg p-gutter-lg">{children}</main>
      </div>
      <IdleWatcher idleSec={env.staffSessionIdleSec} />
    </div>
  );
}

import { Badge, StatePanel } from '@hunchlabs/ui';
import Link from 'next/link';

import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { PageHeader } from '@/components/page-header';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import { formatDateTime, label } from '@/lib/format';
import { sectionPermissions } from '@/lib/nav';

export const dynamic = 'force-dynamic';

const STATUSES = ['ACTIVE', 'SUSPENDED', 'PENDING_DELETION', 'DELETED'] as const;

export default async function UsersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/users') });
  if (!allowed) return <NoAccess section="users" />;
  const params = await searchParams;
  const q = params['q']?.trim() ?? '';
  const status = STATUSES.find((value) => value === params['status']);
  const staffOnly = params['staffOnly'] === 'true';
  const client = createAdminClient(accessToken);
  const results =
    q.length >= 2 || status || staffOnly
      ? await load('GET /v1/admin/users', () => client.identity.searchUsers({ ...(q.length >= 2 ? { q } : {}), ...(status ? { status } : {}), ...(staffOnly ? { staffOnly: true } : {}), limit: 25, ...(params['cursor'] ? { cursor: params['cursor'] } : {}) }))
      : null;
  return (
    <>
      <PageHeader title="Users" description="Search by e-mail or mobile (exact), name, or id. Contacts stay masked; revealing them needs a reason and is audited." />
      <form className="flex flex-wrap items-end gap-gutter-sm" role="search">
        <label className="flex min-w-[280px] flex-1 flex-col gap-gutter-xs font-label text-label-sm text-muted">
          Search
          <input name="q" defaultValue={q} minLength={2} maxLength={120} placeholder="name@example.com, 98765 43210, name or id" className="rounded-md border border-slate bg-obsidian px-gutter-sm py-gutter-xs text-cloud" />
        </label>
        <label className="flex flex-col gap-gutter-xs font-label text-label-sm text-muted">
          Status
          <select name="status" defaultValue={status ?? ''} className="rounded-md border border-slate bg-obsidian px-gutter-sm py-gutter-xs text-cloud">
            <option value="">Any</option>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {label(value)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-gutter-xs font-label text-label-sm text-muted">
          <input type="checkbox" name="staffOnly" value="true" defaultChecked={staffOnly} /> Staff only
        </label>
        <button type="submit" className="rounded-md border border-slate px-gutter-md py-gutter-xs text-cloud hover:bg-slate/60">
          Search
        </button>
      </form>
      {results === null ? (
        <StatePanel kind="empty" title="Search to begin" description="Enter at least 2 characters, or filter by status." />
      ) : results.ok ? (
        results.data.items.length === 0 ? (
          <StatePanel kind="empty" title="No matches" description="E-mail and mobile searches match exactly." />
        ) : (
          <div className="overflow-x-auto rounded-md border border-slate">
            <table className="w-full text-left text-body-md">
              <thead className="bg-obsidian font-label text-label-sm text-muted">
                <tr>
                  <th className="px-gutter-md py-gutter-sm">User</th>
                  <th className="px-gutter-md py-gutter-sm">Contacts</th>
                  <th className="px-gutter-md py-gutter-sm">Status</th>
                  <th className="px-gutter-md py-gutter-sm">Joined</th>
                </tr>
              </thead>
              <tbody>
                {results.data.items.map((user) => (
                  <tr key={user.id} className="border-t border-slate">
                    <td className="px-gutter-md py-gutter-sm">
                      <Link href={`/users/${user.id}`} className="text-cloud underline-offset-4 hover:underline">
                        {user.nameMasked ?? `User ${user.id.slice(0, 8)}`}
                      </Link>
                      {user.platformRoles.map((role) => (
                        <Badge key={role} tone="primary" className="ml-gutter-xs">
                          {role}
                        </Badge>
                      ))}
                    </td>
                    <td className="px-gutter-md py-gutter-sm text-muted">{[user.emailMasked, user.phoneMasked].filter(Boolean).join(' · ') || '—'}</td>
                    <td className="px-gutter-md py-gutter-sm">
                      <Badge tone={user.status === 'ACTIVE' ? 'success' : 'warning'}>{label(user.status)}</Badge>
                    </td>
                    <td className="px-gutter-md py-gutter-sm text-muted">{formatDateTime(user.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : (
        <EndpointState error={results.error} subject="users" />
      )}
      {results?.ok && results.data.page.nextCursor ? (
        <Link
          href={`/users?${new URLSearchParams({ ...(q ? { q } : {}), ...(status ? { status } : {}), ...(staffOnly ? { staffOnly: 'true' } : {}), cursor: results.data.page.nextCursor }).toString()}`}
          className="self-start font-label text-label-lg text-cloud underline underline-offset-4"
        >
          Next page
        </Link>
      ) : null}
    </>
  );
}

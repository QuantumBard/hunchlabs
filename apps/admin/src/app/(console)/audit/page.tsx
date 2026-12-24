import Link from 'next/link';

import { AuditEntries } from '@/components/audit-trail';
import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { PageHeader } from '@/components/page-header';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import { sectionPermissions } from '@/lib/nav';

export const dynamic = 'force-dynamic';

const FILTERS = ['action', 'actorUserId', 'resourceType', 'resourceId'] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The full append-only audit log (`admin.audit:read`). Reading it is itself audited. */
export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/audit') });
  if (!allowed) return <NoAccess section="the audit log" />;
  const params = await searchParams;
  const filters: Record<string, string> = {};
  for (const key of FILTERS) {
    const value = params[key]?.trim();
    if (!value) continue;
    if (key === 'actorUserId' && !UUID.test(value)) continue;
    filters[key] = value.slice(0, 128);
  }
  const client = createAdminClient(accessToken);
  const log = await load('GET /v1/admin/audit-logs', () => client.identity.auditLogs({ ...filters, limit: 50, ...(params['cursor'] ? { cursor: params['cursor'] } : {}) }));
  return (
    <>
      <PageHeader title="Audit log" description="Every staff action with actor, resource, request id and reason. Append-only." />
      <form className="grid grid-cols-1 gap-gutter-sm md:grid-cols-5" role="search">
        {FILTERS.map((key) => (
          <label key={key} className="flex flex-col gap-gutter-xs font-label text-label-sm text-muted">
            {key === 'action' ? 'Action starts with' : key === 'actorUserId' ? 'Actor id' : key === 'resourceType' ? 'Resource type' : 'Resource id'}
            <input name={key} defaultValue={filters[key] ?? ''} className="rounded-md border border-slate bg-obsidian px-gutter-sm py-gutter-xs text-cloud" />
          </label>
        ))}
        <button type="submit" className="self-end rounded-md border border-slate px-gutter-md py-gutter-xs text-cloud hover:bg-slate/60">
          Filter
        </button>
      </form>
      {log.ok ? <AuditEntries entries={log.data.items} /> : <EndpointState error={log.error} subject="the audit log" />}
      {log.ok && log.data.page.nextCursor ? (
        <Link href={`/audit?${new URLSearchParams({ ...filters, cursor: log.data.page.nextCursor }).toString()}`} className="self-start font-label text-label-lg text-cloud underline underline-offset-4">
          Older entries
        </Link>
      ) : null}
    </>
  );
}

import type { AdminAuditEntryDto, AuditTrailResourceType } from '@hunchlabs/contracts';
import { StatePanel } from '@hunchlabs/ui';

import type { AdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { formatDateTime } from '@/lib/format';

import { EndpointState } from './endpoint-state';
import { Section } from './page-header';

export function AuditEntries({ entries }: { entries: readonly AdminAuditEntryDto[] }) {
  if (entries.length === 0) return <StatePanel kind="empty" title="No recorded decisions yet" description="Every decision on this record will appear here." />;
  return (
    <ol className="flex flex-col gap-gutter-sm">
      {entries.map((entry) => (
        <li key={entry.id} className="rounded-md border border-slate bg-obsidian/60 p-gutter-md">
          <div className="flex flex-wrap items-baseline justify-between gap-gutter-sm">
            <span className="font-label text-label-lg text-cloud">{entry.action}</span>
            <time className="font-label text-label-sm text-muted" dateTime={entry.createdAt}>
              {formatDateTime(entry.createdAt)}
            </time>
          </div>
          <p className="text-body-md text-muted">
            {entry.actorLabel ?? 'System'} · {entry.actorType.toLowerCase()} · request {entry.requestId}
          </p>
          {entry.reason ? <p className="text-body-md text-cloud">Reason: {entry.reason}</p> : null}
        </li>
      ))}
    </ol>
  );
}

/** Decision history for one record (`GET /v1/admin/audit-logs/trail`; read access is not listed). */
export async function AuditTrail({ client, resourceType, resourceId }: { client: AdminClient; resourceType: AuditTrailResourceType; resourceId: string }) {
  const trail = await load('GET /v1/admin/audit-logs/trail', () => client.identity.auditTrail(resourceType, resourceId));
  return (
    <Section title="Audit trail" description="Who decided what, when, and why. Entries are append-only.">
      {trail.ok ? <AuditEntries entries={trail.data} /> : <EndpointState error={trail.error} subject="this audit trail" />}
    </Section>
  );
}

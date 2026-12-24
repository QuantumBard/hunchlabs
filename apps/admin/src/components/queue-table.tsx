import type { AdminQueueItemDto } from '@hunchlabs/contracts';
import { Badge, StatePanel } from '@hunchlabs/ui';
import Link from 'next/link';

import { formatDateTime, label, shortId } from '@/lib/format';

import { SlaBadge } from './sla-badge';

export function QueueTable({
  items,
  hrefFor,
  now,
  viewerId,
  empty = 'Nothing waiting in this queue.',
}: {
  items: readonly AdminQueueItemDto[];
  hrefFor: (item: AdminQueueItemDto) => string;
  now: Date;
  viewerId: string;
  empty?: string;
}) {
  if (items.length === 0) return <StatePanel kind="empty" title="Queue is clear" description={empty} />;
  return (
    <div className="overflow-x-auto rounded-md border border-slate">
      <table className="w-full text-left text-body-md">
        <thead className="bg-obsidian font-label text-label-sm text-muted">
          <tr>
            <th className="px-gutter-md py-gutter-sm">Item</th>
            <th className="px-gutter-md py-gutter-sm">Status</th>
            <th className="px-gutter-md py-gutter-sm">SLA</th>
            <th className="px-gutter-md py-gutter-sm">Assigned</th>
            <th className="px-gutter-md py-gutter-sm">Opened</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id} className="border-t border-slate hover:bg-carbon/60">
              <td className="px-gutter-md py-gutter-sm">
                <Link href={hrefFor(item)} className="text-cloud underline-offset-4 hover:underline">
                  {item.title}
                </Link>
                <div className="font-label text-label-sm text-muted">
                  {label(item.subjectType)} · {shortId(item.subjectId)}
                </div>
              </td>
              <td className="px-gutter-md py-gutter-sm">
                <Badge tone="neutral">{label(item.status)}</Badge>
              </td>
              <td className="px-gutter-md py-gutter-sm">
                <SlaBadge startAt={item.createdAt} dueAt={item.slaDueAt} now={now} />
              </td>
              <td className="px-gutter-md py-gutter-sm text-muted">
                {item.assignedToUserId === null ? 'Unassigned' : item.assignedToUserId === viewerId ? 'You' : shortId(item.assignedToUserId)}
              </td>
              <td className="px-gutter-md py-gutter-sm text-muted">{formatDateTime(item.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

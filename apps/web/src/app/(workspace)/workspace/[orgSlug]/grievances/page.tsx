'use client';

import { useState } from 'react';
import { grievanceResponseSchema, grievanceStatusSchema, type GrievanceDto, type GrievanceStatus } from '@hunchlabs/contracts';
import type { Paginated } from '@hunchlabs/api-client';
import { Button, Select, StatePanel, StatusBadge, Textarea, humaniseEnum } from '@hunchlabs/ui';
import { WorkspaceShell } from '@/components/workspace-shell';
import { Notice, QueryState, Section, useAction } from '@/components/seller/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { useNotify } from '@/hooks/use-notify';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { formatIstDateTime } from '@/lib/public-data/format';

function GrievanceCard({ grievance, onChanged }: { grievance: GrievanceDto; onChanged: () => void }) {
  const { api } = useSellerOrg();
  const { notify } = useNotify();
  const respond = useAction();
  const [body, setBody] = useState('');
  const closed = grievance.status === 'RESOLVED' || grievance.status === 'CLOSED';

  async function onRespond() {
    const parsed = grievanceResponseSchema.safeParse({ body: body.trim() });
    if (!parsed.success) return;
    const result = await respond.run(() => api.finance.respondToGrievance(grievance.id, parsed.data));
    if (result.ok) {
      setBody('');
      notify('Reply sent to the buyer.');
      onChanged();
    }
  }

  return (
    <li className="flex flex-col gap-gutter-sm rounded-sm border border-slate bg-obsidian p-gutter-md">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <span className="font-title text-title-md text-cloud">
          {grievance.ticketNumber} · {grievance.subject}
        </span>
        <StatusBadge kind="grievance" status={grievance.status} />
      </div>
      <p className="font-label text-label-sm text-muted">
        {humaniseEnum(grievance.category)} · reply by {formatIstDateTime(grievance.acknowledgeBy)} · resolve by {formatIstDateTime(grievance.resolveBy)}
      </p>
      <ol className="flex flex-col gap-gutter-xs">
        {grievance.messages.map((message) => (
          <li key={message.id} className="rounded-sm border border-slate/60 p-gutter-sm">
            <span className="font-label text-label-sm text-muted">
              {message.authorRole === 'SELLER' ? 'You' : message.authorRole === 'BUYER' ? 'Buyer' : 'HunchLabs'} · {formatIstDateTime(message.createdAt)}
            </span>
            <p className="whitespace-pre-line font-body text-body-md text-cloud">{message.body}</p>
          </li>
        ))}
      </ol>
      {grievance.resolution ? <Notice tone="info">Resolution: {grievance.resolution}</Notice> : null}
      {!closed ? (
        <div className="flex flex-col gap-gutter-sm">
          <Textarea id={`reply-${grievance.id}`} label="Reply to the buyer" rows={3} maxLength={5000} value={body} onChange={(e) => setBody(e.target.value)} hint="At least 5 characters. HunchLabs' grievance officer can see this thread." />
          <Notice error={respond.error} />
          <div>
            <Button size="sm" disabled={body.trim().length < 5} loading={respond.pending} onClick={() => void onRespond()}>
              Send reply
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

/** Buyer issues (CP E-Com Rules grievance timelines): acknowledge in 48 h, resolve in 1 month. */
export default function SellerGrievancesPage() {
  const { api, can, orgSlug } = useSellerOrg();
  const [status, setStatus] = useState<GrievanceStatus | ''>('');
  const grievances = useApiQuery<Paginated<GrievanceDto>>(can('grievance:respond') ? `seller-grievances:${orgSlug}:${status}` : null, (signal) =>
    api.finance.grievances({ limit: 50, ...(status ? { status } : {}) }, { signal }),
  );
  if (!can('grievance:respond')) {
    return (
      <WorkspaceShell pageTitle="Buyer issues">
        <StatePanel kind="permission" title="No access to buyer issues" description="Ask an owner or admin for access." />
      </WorkspaceShell>
    );
  }
  return (
    <WorkspaceShell pageTitle="Buyer issues">
      <Section
        title="Buyer issues"
        description="Reply quickly: buyers see your answers, and unresolved issues are escalated to HunchLabs."
        actions={
          <Select id="gr-status" label="Status" value={status} onChange={(e) => setStatus(e.target.value as GrievanceStatus | '')} className="min-w-[180px]">
            <option value="">All</option>
            {grievanceStatusSchema.options.map((option) => (
              <option key={option} value={option}>
                {humaniseEnum(option)}
              </option>
            ))}
          </Select>
        }
      >
        <QueryState query={grievances} loadingLabel="Loading issues" empty={(page) => (page.items.length === 0 ? <p className="font-body text-body-md text-muted">No buyer issues right now.</p> : null)}>
          {(page) => (
            <ul className="flex flex-col gap-gutter-md">
              {page.items.map((grievance) => (
                <GrievanceCard key={grievance.id} grievance={grievance} onChanged={grievances.reload} />
              ))}
            </ul>
          )}
        </QueryState>
      </Section>
    </WorkspaceShell>
  );
}

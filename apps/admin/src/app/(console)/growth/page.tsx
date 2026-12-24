import type { AdminWaitlistEntryDto, InviteCodeDto } from '@hunchlabs/contracts';
import { Badge, StatePanel } from '@hunchlabs/ui';

import { DecisionForm } from '@/components/decision-form';
import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { PageHeader, Section } from '@/components/page-header';
import { runAdminAction } from '@/lib/actions/admin-action';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import { inviteCodeDisableSpec, inviteCodesCreateSpec, waitlistInviteCohortSpec } from '@/lib/decisions/specs';
import { formatDateTime, label } from '@/lib/format';
import { inviteCodeState } from '@/lib/growth';
import { sectionPermissions } from '@/lib/nav';

export const dynamic = 'force-dynamic';

const cell = 'px-gutter-md py-gutter-sm';

/** Pilot access (growth): sellers need an invite code to create a workspace; codes come from cohorts or the waitlist. */
export default async function GrowthPage() {
  const { staff, accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/growth') });
  if (!allowed) return <NoAccess section="invites and the waitlist" />;
  const client = createAdminClient(accessToken);
  const [codes, waitlist] = await Promise.all([
    load('GET /v1/admin/invite-codes', () => client.growth.inviteCodes({ limit: 100 })),
    load('GET /v1/admin/waitlist', () => client.growth.waitlist({ role: 'SELLER', status: 'WAITING', limit: 50 })),
  ]);
  const now = new Date();
  return (
    <>
      <PageHeader title="Invites & waitlist" description="During the pilot a business needs an invite code to create a seller workspace." />
      <div className="grid grid-cols-1 gap-gutter-lg xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="flex flex-col gap-gutter-lg">
          <Section title="Invite codes" description="Newest first. Share a code with the business; it is entered when the workspace is created.">
            {codes.ok ? <InviteCodeTable codes={codes.data} now={now} staff={staff} /> : <EndpointState error={codes.error} subject="invite codes" />}
          </Section>
          <Section title="Seller waitlist" description="Waiting entries by score. Contacts are masked.">
            {waitlist.ok ? <WaitlistTable entries={waitlist.data} /> : <EndpointState error={waitlist.error} subject="the waitlist" />}
          </Section>
        </div>
        <div className="flex flex-col gap-gutter-lg">
          <DecisionForm spec={inviteCodesCreateSpec(staff)} action={runAdminAction} showResult />
          <DecisionForm spec={waitlistInviteCohortSpec(staff)} action={runAdminAction} showResult />
        </div>
      </div>
    </>
  );
}

function InviteCodeTable({ codes, now, staff }: { codes: readonly InviteCodeDto[]; now: Date; staff: Parameters<typeof inviteCodeDisableSpec>[1] }) {
  if (codes.length === 0) return <StatePanel kind="empty" title="No invite codes yet" description="Create codes for a cohort, or invite from the waitlist." />;
  return (
    <div className="overflow-x-auto rounded-md border border-slate">
      <table className="w-full text-left text-body-md">
        <thead className="bg-obsidian font-label text-label-sm text-muted">
          <tr>
            <th className={cell}>Code</th>
            <th className={cell}>For</th>
            <th className={cell}>Cohort</th>
            <th className={cell}>Uses</th>
            <th className={cell}>Expires</th>
            <th className={cell}>State</th>
            <th className={cell}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {codes.map((code) => {
            const state = inviteCodeState(code, now);
            return (
              <tr key={code.id} className="border-t border-slate align-top">
                <td className={`${cell} font-mono text-cloud`}>{code.code}</td>
                <td className={cell}>{label(code.role)}</td>
                <td className={cell}>{code.cohort ?? '—'}</td>
                <td className={cell}>
                  {code.uses} / {code.maxUses}
                </td>
                <td className={cell}>{code.expiresAt ? formatDateTime(code.expiresAt) : 'Never'}</td>
                <td className={cell}>
                  <Badge tone={state.tone}>{state.text}</Badge>
                </td>
                <td className={cell}>
                  {state.text === 'Active' ? (
                    <details>
                      <summary className="cursor-pointer font-label text-label-sm text-muted hover:text-cloud">Disable…</summary>
                      <div className="mt-gutter-sm min-w-[280px]">
                        <DecisionForm spec={inviteCodeDisableSpec(code, staff)} action={runAdminAction} />
                      </div>
                    </details>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function WaitlistTable({ entries }: { entries: readonly AdminWaitlistEntryDto[] }) {
  if (entries.length === 0) return <StatePanel kind="empty" title="Nobody is waiting" description="New sign-ups on the waitlist appear here." />;
  return (
    <div className="overflow-x-auto rounded-md border border-slate">
      <table className="w-full text-left text-body-md">
        <thead className="bg-obsidian font-label text-label-sm text-muted">
          <tr>
            <th className={cell}>#</th>
            <th className={cell}>Brand</th>
            <th className={cell}>Category</th>
            <th className={cell}>City</th>
            <th className={cell}>Audience</th>
            <th className={cell}>Instagram</th>
            <th className={cell}>Score</th>
            <th className={cell}>Referred</th>
            <th className={cell}>Joined</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.id} className="border-t border-slate">
              <td className={cell}>{entry.position ?? '—'}</td>
              <td className={`${cell} text-cloud`}>
                {entry.brand ?? '—'}
                <div className="font-label text-label-sm text-muted">{entry.emailMasked ?? entry.phoneMasked ?? 'No contact'}</div>
              </td>
              <td className={cell}>{entry.categoryHint ?? '—'}</td>
              <td className={cell}>{entry.city ?? '—'}</td>
              <td className={cell}>{entry.audienceSizeBucket ?? '—'}</td>
              <td className={cell}>{entry.instagramHandle ? `@${entry.instagramHandle.replace(/^@/, '')}` : '—'}</td>
              <td className={cell}>{entry.score ?? '—'}</td>
              <td className={cell}>{entry.referredCount}</td>
              <td className={cell}>{formatDateTime(entry.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

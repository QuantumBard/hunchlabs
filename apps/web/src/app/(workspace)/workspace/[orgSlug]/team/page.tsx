'use client';

import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ShieldCheck, UserPlus } from 'lucide-react';
import {
  emailSchema,
  ORGANISATION_ROLE_LABELS,
  type InvitableOrganisationRole,
  type InvitationSentDto,
  type TeamInvitationDto,
  type TeamInvitationListDto,
  type TeamMemberDto,
  type TeamMemberListDto,
} from '@hunchlabs/contracts';
import { Badge, Button, Card, Input, Modal, Select, StatePanel } from '@hunchlabs/ui';
import { AuthAlert, AuthNotice } from '@/components/auth/auth-nav';
import { isStepUpCancelled, useStepUpAction } from '@/components/auth/step-up-dialog';
import { useAccountResource } from '@/components/auth/use-account-resource';
import { WorkspaceShell } from '@/components/workspace-shell';
import { useOptionalSellerOrg } from '@/hooks/use-seller-org';
import { apiRequest, isApiError } from '@/lib/session/api';
import { describeAuthError } from '@/lib/session/auth-errors';
import { rememberLastOrganisation } from '@/lib/session/cookies';
import { refreshMe, useMe } from '@/lib/session/use-me';

type Confirm =
  | { kind: 'remove'; member: TeamMemberDto }
  | { kind: 'leave'; member: TeamMemberDto }
  | { kind: 'transfer'; member: TeamMemberDto };

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function memberName(member: TeamMemberDto): string {
  return member.name ?? member.emailMasked ?? 'Team member';
}

function teamErrorMessage(error: unknown, context: 'remove' | 'leave' | 'role' | 'invite' | 'transfer' | 'invitation'): string {
  if (isApiError(error) && (error.status === 409 || error.code === 'CONFLICT')) {
    if (context === 'remove' || context === 'leave' || context === 'role') {
      return 'Every workspace needs an owner. Transfer ownership to someone else first.';
    }
    if (context === 'invite') {
      return 'This person already has a pending invitation or is already on the team.';
    }
  }
  if (isApiError(error) && error.status === 403 && error.code !== 'STEP_UP_REQUIRED') {
    return 'Your role doesn’t allow this change.';
  }
  return describeAuthError(error).message;
}

function TeamContent({ orgSlug }: { orgSlug: string }) {
  const router = useRouter();
  const sellerOrg = useOptionalSellerOrg();
  const { me, status: meStatus, error: meError, refresh } = useMe();
  const membership = me?.memberships.find((item) => item.organisationSlug === orgSlug) ?? null;
  const organisationId = sellerOrg?.organisationId ?? membership?.organisationId ?? null;
  const organisationName = sellerOrg?.organisationName ?? membership?.organisationName ?? 'this workspace';

  const [version, setVersion] = useState(0);
  const members = useAccountResource<TeamMemberListDto>(
    organisationId ? `/organisations/${organisationId}/members` : null,
    version,
    organisationId,
  );
  const viewer = members.status === 'ready' ? members.data.viewer : null;
  const invitations = useAccountResource<TeamInvitationListDto>(
    organisationId && viewer?.canManageMembers ? `/organisations/${organisationId}/invitations` : null,
    version,
    organisationId,
  );
  const { run, dialog } = useStepUpAction();

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<InvitableOrganisationRole | ''>('');
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [devAcceptUrl, setDevAcceptUrl] = useState<string | null>(null);
  const [transferTo, setTransferTo] = useState('');
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (membership) rememberLastOrganisation(orgSlug);
  }, [membership, orgSlug]);

  if (!me || !organisationId) {
    if (meStatus === 'error') {
      return (
        <StatePanel
          kind="error"
          title="We couldn’t load your workspace"
          description={meError ? describeAuthError(meError).message : 'Please try again.'}
          actionLabel="Try again"
          onAction={() => void refresh()}
        />
      );
    }
    if (me && !organisationId) {
      return (
        <StatePanel
          kind="permission"
          title="You’re not a member of this workspace"
          description="Ask an owner to invite you, or open one of your own workspaces."
          actionLabel="Your workspaces"
          actionHref="/workspace"
        />
      );
    }
    return <StatePanel kind="loading" title="Loading your team" description="" />;
  }

  const orgId = organisationId;
  const base = `/organisations/${orgId}`;
  const reload = () => setVersion((value) => value + 1);

  async function syncMe() {
    await Promise.all([refreshMe().catch(() => null), sellerOrg?.reloadMe().catch(() => undefined)]);
  }

  async function mutate(key: string, action: string, fn: (token: string) => Promise<unknown>): Promise<boolean> {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      await run(fn, action);
      return true;
    } catch (mutationError) {
      if (!isStepUpCancelled(mutationError)) {
        const context = key.split(':')[0] as Parameters<typeof teamErrorMessage>[1];
        setError(teamErrorMessage(mutationError, context));
      }
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function changeRole(member: TeamMemberDto, role: InvitableOrganisationRole) {
    if (role === member.role) return;
    const ok = await mutate(`role:${member.membershipId}`, 'Change a team member’s role', (token) =>
      apiRequest<unknown>(`${base}/members/${member.membershipId}`, {
        method: 'PATCH',
        accessToken: token,
        organisationId: orgId,
        body: { role },
      }),
    );
    if (ok) {
      setNotice(`${memberName(member)} is now ${ORGANISATION_ROLE_LABELS[role]}.`);
      reload();
    }
  }

  async function confirmAction() {
    if (!confirm) return;
    const { kind, member } = confirm;
    // Close first so the step-up dialog (if the API asks for it) isn't hidden behind this one.
    setConfirm(null);
    if (kind === 'transfer') {
      const ok = await mutate('transfer', 'Transfer ownership', (token) =>
        apiRequest<unknown>(`${base}/ownership-transfer`, {
          method: 'POST',
          accessToken: token,
          organisationId: orgId,
          body: { toMembershipId: member.membershipId },
        }),
      );
      if (ok) {
        setTransferTo('');
        setNotice(`${memberName(member)} is now the owner of ${organisationName}. You’re now an Admin.`);
        await syncMe();
        reload();
      }
      return;
    }
    const ok = await mutate(
      `${kind}:${member.membershipId}`,
      kind === 'leave' ? 'Leave this workspace' : 'Remove a team member',
      (token) =>
        apiRequest<unknown>(`${base}/members/${member.membershipId}`, {
          method: 'DELETE',
          accessToken: token,
          organisationId: orgId,
        }),
    );
    if (!ok) return;
    if (kind === 'leave') {
      await syncMe();
      router.replace('/auth/continue');
      return;
    }
    setNotice(`${memberName(member)} was removed from ${organisationName}.`);
    reload();
  }

  async function sendInvite(event: FormEvent, role: InvitableOrganisationRole | null) {
    event.preventDefault();
    setInviteError(null);
    setDevAcceptUrl(null);
    setNotice(null);
    const parsed = emailSchema.safeParse(inviteEmail);
    if (!parsed.success) {
      setInviteError('Enter a valid email address.');
      return;
    }
    if (!role) return;
    setBusy('invite');
    try {
      const sent = await run(
        (token) =>
          apiRequest<InvitationSentDto>(`${base}/invitations`, {
            method: 'POST',
            accessToken: token,
            organisationId: orgId,
            body: { email: parsed.data, role },
          }),
        'Invite a team member',
      );
      setInviteEmail('');
      setNotice(`Invitation sent to ${sent.invitation.emailMasked} as ${sent.invitation.roleLabel}.`);
      setDevAcceptUrl(sent.devAcceptUrl);
      reload();
    } catch (sendError) {
      if (!isStepUpCancelled(sendError)) setInviteError(teamErrorMessage(sendError, 'invite'));
    } finally {
      setBusy(null);
    }
  }

  async function resend(invitation: TeamInvitationDto) {
    const ok = await mutate(`invitation:${invitation.id}`, 'Resend an invitation', (token) =>
      apiRequest<unknown>(`${base}/invitations/${invitation.id}/resend`, {
        method: 'POST',
        accessToken: token,
        organisationId: orgId,
        body: {},
      }),
    );
    if (ok) {
      setNotice(`Invitation resent to ${invitation.email ?? invitation.emailMasked}.`);
      reload();
    }
  }

  async function revoke(invitation: TeamInvitationDto) {
    const ok = await mutate(`invitation:${invitation.id}`, 'Revoke an invitation', (token) =>
      apiRequest<unknown>(`${base}/invitations/${invitation.id}`, {
        method: 'DELETE',
        accessToken: token,
        organisationId: orgId,
      }),
    );
    if (ok) {
      setNotice(`Invitation to ${invitation.email ?? invitation.emailMasked} revoked.`);
      reload();
    }
  }

  if (members.status === 'loading') return <StatePanel kind="loading" title="Loading your team" description="" />;

  if (members.status === 'error') {
    if (members.error.status === 403) {
      return (
        <StatePanel
          kind="permission"
          title="Your role can’t view the team"
          description="Ask an owner or admin of this workspace for access."
        />
      );
    }
    return (
      <StatePanel
        kind="error"
        title="We couldn’t load your team"
        description={describeAuthError(members.error).message}
        requestId={members.error.requestId ?? undefined}
        actionLabel="Try again"
        onAction={reload}
      />
    );
  }

  const { members: memberList, viewer: teamViewer } = members.data;
  const assignable = teamViewer.assignableRoles;
  const defaultRole: InvitableOrganisationRole | null = assignable.includes('VIEWER') ? 'VIEWER' : (assignable[0] ?? null);
  const pending =
    invitations.status === 'ready'
      ? invitations.data.invitations.filter((invitation) => invitation.status === 'PENDING' || invitation.status === 'EXPIRED')
      : [];
  const transferCandidates = memberList.filter(
    (member) => !member.isCurrentUser && member.status === 'ACTIVE' && member.role !== 'OWNER',
  );

  return (
    <div className="flex flex-col gap-gutter-lg">
      <AuthAlert message={error} />
      <AuthNotice message={notice} />

      <Card variant="surface" className="p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h2 className="font-title text-title-md text-cloud">Members</h2>
            <p className="font-body text-body-md text-muted">
              {memberList.length === 1 ? '1 person' : `${memberList.length} people`} in {organisationName}. You’re{' '}
              {ORGANISATION_ROLE_LABELS[teamViewer.role]}.
            </p>
          </div>
        </div>

        {memberList.length === 0 ? (
          <StatePanel kind="empty" title="No members yet" description="Invite your team to get started." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left font-body text-body-md">
              <thead>
                <tr className="border-b border-slate font-label text-label-sm text-muted">
                  <th scope="col" className="py-gutter-sm pr-gutter-md font-normal">Name</th>
                  <th scope="col" className="py-gutter-sm pr-gutter-md font-normal">Role</th>
                  <th scope="col" className="py-gutter-sm pr-gutter-md font-normal">Joined</th>
                  <th scope="col" className="py-gutter-sm font-normal">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {memberList.map((member) => {
                  const canAssign =
                    member.manageable &&
                    member.role !== 'OWNER' &&
                    !member.isCurrentUser &&
                    assignable.includes(member.role as InvitableOrganisationRole);
                  return (
                    <tr key={member.membershipId} className="border-b border-slate last:border-b-0 align-middle">
                      <td className="py-gutter-sm pr-gutter-md">
                        <div className="flex flex-col">
                          <span className="text-cloud flex items-center gap-gutter-xs">
                            {memberName(member)}
                            {member.isCurrentUser ? <Badge tone="neutral">You</Badge> : null}
                            {member.status !== 'ACTIVE' ? <Badge tone="warning">Suspended</Badge> : null}
                          </span>
                          {member.name && member.emailMasked ? (
                            <span className="font-label text-label-sm text-muted">{member.emailMasked}</span>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-gutter-sm pr-gutter-md">
                        {canAssign ? (
                          <select
                            id={`role-${member.membershipId}`}
                            aria-label={`Role for ${memberName(member)}`}
                            value={member.role}
                            disabled={busy === `role:${member.membershipId}`}
                            onChange={(event) =>
                              void changeRole(member, event.target.value as InvitableOrganisationRole)
                            }
                            className="min-h-[40px] rounded-sm border border-slate bg-obsidian px-3 py-2 font-label text-label-sm text-cloud focus:border-accent-red focus:outline-none focus:ring-2 focus:ring-accent-red disabled:opacity-60"
                          >
                            {assignable.map((role) => (
                              <option key={role} value={role}>
                                {ORGANISATION_ROLE_LABELS[role]}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <Badge tone={member.role === 'OWNER' ? 'primary' : 'neutral'}>
                            {ORGANISATION_ROLE_LABELS[member.role]}
                          </Badge>
                        )}
                      </td>
                      <td className="py-gutter-sm pr-gutter-md text-muted">{formatDate(member.joinedAt)}</td>
                      <td className="py-gutter-sm text-right">
                        {member.isCurrentUser ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={busy === `leave:${member.membershipId}`}
                            onClick={() => setConfirm({ kind: 'leave', member })}
                          >
                            Leave
                          </Button>
                        ) : member.manageable ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={busy === `remove:${member.membershipId}`}
                            onClick={() => setConfirm({ kind: 'remove', member })}
                          >
                            Remove
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {teamViewer.canManageMembers && defaultRole ? (
        <Card variant="surface" className="p-gutter-lg flex flex-col gap-gutter-md">
          <div>
            <h2 className="font-title text-title-md text-cloud">Invite a teammate</h2>
            <p className="font-body text-body-md text-muted">
              They’ll get an email with a link that’s valid for 7 days. They must sign in with this email to join.
            </p>
          </div>
          <form onSubmit={(event) => void sendInvite(event, inviteRole || defaultRole)} className="flex flex-col md:flex-row md:items-end gap-gutter-sm" noValidate>
            <div className="flex-1">
              <Input
                id="invite-email"
                type="email"
                label="Email"
                autoComplete="off"
                value={inviteEmail}
                onChange={(event) => setInviteEmail(event.target.value)}
                error={inviteError ?? undefined}
              />
            </div>
            <Select
              id="invite-role"
              label="Role"
              value={inviteRole || defaultRole}
              onChange={(event) => setInviteRole(event.target.value as InvitableOrganisationRole)}
            >
              {assignable.map((role) => (
                <option key={role} value={role}>
                  {ORGANISATION_ROLE_LABELS[role]}
                </option>
              ))}
            </Select>
            <Button type="submit" loading={busy === 'invite'} icon={<UserPlus className="w-4 h-4" aria-hidden="true" />}>
              Send invite
            </Button>
          </form>
          {devAcceptUrl ? (
            <div className="rounded-sm border border-slate bg-obsidian p-gutter-sm font-body text-body-sm text-muted">
              <Badge tone="demo">Local only</Badge>{' '}
              Email isn’t sent in local development. Open the invitation with:{' '}
              <a href={devAcceptUrl} className="break-all text-accent-red hover:text-cloud">
                {devAcceptUrl}
              </a>
            </div>
          ) : null}

          <div className="flex flex-col gap-gutter-sm">
            <h3 className="font-label text-label-lg text-cloud">Pending invitations</h3>
            {invitations.status === 'loading' ? (
              <p className="font-body text-body-md text-muted">Loading…</p>
            ) : invitations.status === 'error' ? (
              <AuthAlert message={describeAuthError(invitations.error).message} />
            ) : pending.length === 0 ? (
              <p className="font-body text-body-md text-muted">No pending invitations.</p>
            ) : (
              <ul className="flex flex-col">
                {pending.map((invitation) => (
                  <li
                    key={invitation.id}
                    className="flex flex-wrap items-center justify-between gap-gutter-sm py-gutter-sm border-t border-slate first:border-t-0"
                  >
                    <div className="flex flex-col">
                      <span className="text-cloud font-body text-body-md flex items-center gap-gutter-xs">
                        {invitation.email ?? invitation.emailMasked}
                        <Badge tone="neutral">{invitation.roleLabel}</Badge>
                        {invitation.status === 'EXPIRED' ? <Badge tone="warning">Expired</Badge> : null}
                      </span>
                      <span className="font-label text-label-sm text-muted">
                        {invitation.status === 'EXPIRED' ? 'Expired' : 'Expires'} {formatDate(invitation.expiresAt)}
                        {invitation.sendCount > 1 ? ` · Sent ${invitation.sendCount} times` : ''}
                      </span>
                    </div>
                    {invitation.manageable ? (
                      <div className="flex gap-gutter-xs">
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={busy === `invitation:${invitation.id}`}
                          onClick={() => void resend(invitation)}
                        >
                          Resend
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => void revoke(invitation)}>
                          Revoke
                        </Button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      ) : null}

      {teamViewer.canTransferOwnership ? (
        <Card variant="surface" className="p-gutter-lg flex flex-col gap-gutter-md">
          <div>
            <h2 className="font-title text-title-md text-cloud">Transfer ownership</h2>
            <p className="font-body text-body-md text-muted">
              The new owner controls payouts and the team. You’ll become an Admin. This needs a code from your
              authenticator app.
            </p>
          </div>
          {transferCandidates.length === 0 ? (
            <p className="font-body text-body-md text-muted">Invite a teammate first. Only active members can become the owner.</p>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-end gap-gutter-sm">
              <Select
                id="transfer-to"
                label="New owner"
                value={transferTo}
                onChange={(event) => setTransferTo(event.target.value)}
              >
                <option value="">Choose a member</option>
                {transferCandidates.map((member) => (
                  <option key={member.membershipId} value={member.membershipId}>
                    {memberName(member)} · {ORGANISATION_ROLE_LABELS[member.role]}
                  </option>
                ))}
              </Select>
              <Button
                variant="secondary"
                disabled={!transferTo}
                loading={busy === 'transfer'}
                onClick={() => {
                  const member = transferCandidates.find((candidate) => candidate.membershipId === transferTo);
                  if (member) setConfirm({ kind: 'transfer', member });
                }}
              >
                Transfer ownership
              </Button>
            </div>
          )}
        </Card>
      ) : null}

      <Card variant="surface" className="p-gutter-lg flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex items-start gap-gutter-sm">
          <ShieldCheck className="w-5 h-5 text-accent-red shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="font-title text-title-md text-cloud">Your sign-in security</h2>
            <p className="font-body text-body-md text-muted">
              {me.session.mfaEnrolled
                ? 'Two-step verification is on for your account.'
                : 'Owners and admins confirm sensitive changes, such as removing an admin or transferring ownership, with an authenticator app.'}
            </p>
          </div>
        </div>
        <Link href="/account/security" className="font-label text-label-lg text-accent-red hover:text-cloud">
          {me.session.mfaEnrolled ? 'Manage security' : 'Set up two-step verification'}
        </Link>
      </Card>

      <Modal
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={
          confirm?.kind === 'leave'
            ? `Leave ${organisationName}?`
            : confirm?.kind === 'transfer'
              ? `Make ${confirm ? memberName(confirm.member) : ''} the owner?`
              : `Remove ${confirm ? memberName(confirm.member) : ''}?`
        }
        description={
          confirm?.kind === 'leave'
            ? 'You’ll lose access to this workspace until someone invites you again.'
            : confirm?.kind === 'transfer'
              ? 'They’ll control payouts and the team, and you’ll become an Admin.'
              : 'They’ll lose access to this workspace straight away.'
        }
        maxWidthClass="max-w-md"
      >
        <div className="flex flex-wrap gap-gutter-sm">
          <Button
            variant={confirm?.kind === 'transfer' ? 'primary' : 'destructive'}
            loading={busy !== null}
            onClick={() => void confirmAction()}
          >
            {confirm?.kind === 'leave' ? 'Leave workspace' : confirm?.kind === 'transfer' ? 'Transfer ownership' : 'Remove'}
          </Button>
          <Button variant="ghost" onClick={() => setConfirm(null)}>
            Cancel
          </Button>
        </div>
      </Modal>
      {dialog}
    </div>
  );
}

export default function TeamSettingsPage() {
  const params = useParams<{ orgSlug: string }>();
  const orgSlug = typeof params?.orgSlug === 'string' ? params.orgSlug : '';
  return (
    <WorkspaceShell pageTitle="Team">
      <TeamContent orgSlug={orgSlug} />
    </WorkspaceShell>
  );
}

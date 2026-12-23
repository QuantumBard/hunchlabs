'use client';

import type { FormEvent } from 'react';
import { useState } from 'react';
import { useParams } from 'next/navigation';
import { PERMISSIONS } from '@hunchlabs/auth';
import type { OrganisationRole } from '@hunchlabs/contracts';
import { Badge, Button, Card, Input, Select, Tabs } from '@hunchlabs/ui';
import { WorkspaceShell } from '@/components/workspace-shell';
import { useWorkspace } from '@/hooks/use-workspace';

type SettingsTab = 'team' | 'org' | 'sec';

export default function TeamSettingsPage() {
  const params = useParams<{ orgSlug: string }>();
  const orgSlug = params.orgSlug || 'kora-foods-lab';
  const { snapshot, can, inviteMember, notify } = useWorkspace();

  const [tab, setTab] = useState<SettingsTab>('team');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Exclude<OrganisationRole, 'OWNER'>>('RESEARCHER');
  const [orgLegalName, setOrgLegalName] = useState('Kora Foods Pvt. Ltd.');
  const [gstin, setGstin] = useState(snapshot.gstin);

  const canManageMembers = can(PERMISSIONS.MEMBER_MANAGE);
  const canManageWorkspace = can(PERMISSIONS.WORKSPACE_MANAGE);
  const activeOrg =
    snapshot.organisations.find((o) => o.slug === orgSlug) ?? snapshot.organisations[0];

  function handleInvite(e: FormEvent) {
    e.preventDefault();
    if (!inviteEmail.includes('@')) {
      notify('Enter a valid teammate work email.');
      return;
    }
    inviteMember(inviteEmail.trim(), inviteRole);
    setInviteEmail('');
  }

  return (
    <WorkspaceShell pageTitle="Team & Settings">
      <section className="flex flex-col gap-gutter-md border-b border-slate pb-gutter-lg">
        <div>
          <h1 className="font-headline text-title-lg md:text-headline-md text-cloud">
            Team, roles &amp; organisation settings
          </h1>
          <p className="font-body text-body-md text-muted">
            Least-privilege access control, GSTIN verification, and account security for{' '}
            {activeOrg?.name}.
          </p>
        </div>
        <Tabs
          ariaLabel="Settings sections"
          value={tab}
          onChange={setTab}
          items={[
            { id: 'team', label: 'Team & Roles', count: snapshot.teamMembers.length },
            { id: 'org', label: 'Organisation & Branding' },
            { id: 'sec', label: 'Security & Audit' },
          ]}
        />
      </section>

      {tab === 'team' ? (
        <div className="flex flex-col gap-gutter-lg">
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
            <Card variant="elevated" redEdge className="lg:col-span-8 flex flex-col gap-gutter-md justify-center">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <h2 className="font-title text-title-md text-cloud">Invite team member</h2>
                <span className="font-label text-label-sm text-muted">
                  Permissions are enforced server-side
                </span>
              </div>
              <form onSubmit={handleInvite} className="grid grid-cols-1 md:grid-cols-12 gap-gutter-sm items-end">
                <div className="md:col-span-6">
                  <Input
                    id="invite-email"
                    type="email"
                    label="Work email"
                    placeholder="priya@korafoods.in"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                  />
                </div>
                <div className="md:col-span-3">
                  <Select
                    id="invite-role"
                    label="Role"
                    value={inviteRole}
                    onChange={(e) =>
                      setInviteRole(e.target.value as Exclude<OrganisationRole, 'OWNER'>)
                    }
                  >
                    <option value="ADMIN">Admin</option>
                    <option value="RESEARCHER">Batch Manager</option>
                    <option value="ANALYST">Ops Analyst</option>
                    <option value="VIEWER">Viewer</option>
                  </Select>
                </div>
                <div className="md:col-span-3">
                  <Button
                    type="submit"
                    disabled={!canManageMembers}
                    title={!canManageMembers ? 'Requires Owner or Admin role' : undefined}
                    className="w-full"
                  >
                    Send invite
                  </Button>
                </div>
              </form>
            </Card>

            <div className="lg:col-span-4 rounded-md bg-gradient-to-b from-carbon to-obsidian border border-slate red-edge-top shadow-[0_20px_48px_-14px_rgba(0,0,0,0.9)] overflow-hidden grid grid-cols-2 items-center">
              <img
                src="/images/3d_security_vault.jpg"
                alt="3D security vault"
                className="w-full h-full object-cover min-h-[140px]"
              />
              <div className="p-gutter-md flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-accent-red">RBAC &amp; MFA</span>
                <span className="font-title text-title-md text-cloud">Least-privilege</span>
                <span className="font-label text-label-sm text-muted">
                  {snapshot.teamMembers.length} members · Audit active
                </span>
              </div>
            </div>
          </section>

          <Card className="flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-md text-cloud">
              Workspace members ({snapshot.teamMembers.length})
            </h2>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate font-label text-label-sm text-muted">
                    <th className="py-2 pr-3">Member</th>
                    <th className="py-2 pr-3">Role</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Last active</th>
                    <th className="py-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate font-body text-body-md">
                  {snapshot.teamMembers.map((m) => (
                    <tr key={m.id}>
                      <td className="py-3 pr-3">
                        <span className="text-cloud block">{m.name}</span>
                        <span className="font-label text-label-sm text-muted">{m.email}</span>
                      </td>
                      <td className="py-3 pr-3 text-cloud">{m.role}</td>
                      <td className="py-3 pr-3">
                        <Badge tone={m.status === 'ACTIVE' ? 'success' : 'warning'}>
                          {m.status}
                        </Badge>
                      </td>
                      <td className="py-3 pr-3 text-muted">{m.lastActiveLabel}</td>
                      <td className="py-3">
                        {m.role === 'OWNER' ? (
                          <span className="font-label text-label-sm text-muted">
                            Transfer restricted
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={!canManageMembers}
                            onClick={() =>
                              notify(
                                `Role update for ${m.name} requires confirmation and audit event.`,
                              )
                            }
                            className="font-label text-label-sm text-accent-red hover:underline disabled:opacity-50"
                          >
                            Change role
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="md:hidden flex flex-col gap-gutter-sm">
              {snapshot.teamMembers.map((m) => (
                <div
                  key={m.id}
                  className="rounded-sm bg-obsidian border border-slate p-gutter-md flex justify-between items-center"
                >
                  <div>
                    <span className="font-title text-title-md text-cloud block">{m.name}</span>
                    <span className="font-label text-label-sm text-muted">
                      {m.role} · {m.lastActiveLabel}
                    </span>
                  </div>
                  <Badge tone={m.status === 'ACTIVE' ? 'success' : 'warning'}>{m.status}</Badge>
                </div>
              ))}
            </div>
          </Card>

          <Card className="flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-md text-cloud">Role permission matrix</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[540px]">
                <thead>
                  <tr className="border-b border-slate font-label text-label-sm text-muted">
                    <th className="py-2 pr-3">Capability</th>
                    <th className="py-2 pr-3">Owner</th>
                    <th className="py-2 pr-3">Admin</th>
                    <th className="py-2 pr-3">Batch Manager</th>
                    <th className="py-2 pr-3">Ops Analyst</th>
                    <th className="py-2">Viewer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate font-body text-body-md">
                  <tr>
                    <td className="py-2 pr-3 text-cloud">View batch ledgers &amp; metrics</td>
                    <td className="py-2 pr-3">Yes</td>
                    <td className="py-2 pr-3">Yes</td>
                    <td className="py-2 pr-3">Yes</td>
                    <td className="py-2 pr-3">Yes</td>
                    <td className="py-2">Assigned</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-3 text-cloud">Configure pre-order values &amp; zones</td>
                    <td className="py-2 pr-3">Yes</td>
                    <td className="py-2 pr-3">Yes</td>
                    <td className="py-2 pr-3">Yes</td>
                    <td className="py-2 pr-3 text-muted">—</td>
                    <td className="py-2 text-muted">—</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-3 text-cloud">Manage escrow, GST &amp; team</td>
                    <td className="py-2 pr-3">Yes</td>
                    <td className="py-2 pr-3">Yes</td>
                    <td className="py-2 pr-3 text-muted">—</td>
                    <td className="py-2 pr-3 text-muted">—</td>
                    <td className="py-2 text-muted">—</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-3 text-cloud">Export dispatch manifests (CSV/PDF)</td>
                    <td className="py-2 pr-3">Yes</td>
                    <td className="py-2 pr-3">Yes</td>
                    <td className="py-2 pr-3">Yes</td>
                    <td className="py-2 pr-3">Yes</td>
                    <td className="py-2 text-muted">—</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : null}

      {tab === 'org' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
          <Card className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <h2 className="font-title text-title-md text-cloud">Organisation profile</h2>
              <Badge tone="success">Verified entity</Badge>
            </div>
            <Input id="org-name" label="Workspace name" defaultValue={activeOrg?.name} />
            <Input
              id="org-legal"
              label="Legal entity name"
              value={orgLegalName}
              onChange={(e) => setOrgLegalName(e.target.value)}
            />
            <Input
              id="org-gstin"
              label="GSTIN"
              value={gstin}
              onChange={(e) => setGstin(e.target.value)}
            />
            <Button
              size="sm"
              disabled={!canManageWorkspace}
              className="self-start"
              onClick={() => notify('Organisation profile saved.')}
            >
              Save organisation details
            </Button>
          </Card>

          <Card className="flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-md text-cloud">Approved branding</h2>
            <p className="font-body text-body-md text-muted">
              Only approved seller logos and semantic theme tokens are permitted on buyer-facing
              pre-order checkouts; arbitrary custom CSS is disabled.
            </p>
            <div className="rounded-sm bg-obsidian border border-slate p-gutter-md flex items-center justify-between">
              <span className="font-body text-body-md text-cloud">Kora_Logo_Light.svg</span>
              <Badge tone="success">Approved</Badge>
            </div>
            <div className="rounded-sm bg-obsidian border border-slate p-gutter-md flex items-center justify-between">
              <span className="font-body text-body-md text-cloud">Theme preset</span>
              <span className="font-label text-label-sm text-accent-red">
                Obsidian + Signal Red
              </span>
            </div>
          </Card>
        </div>
      ) : null}

      {tab === 'sec' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
          <Card className="flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-md text-cloud">
              Account security &amp; sessions
            </h2>
            <div className="divide-y divide-slate font-body text-body-md">
              <div className="py-2.5 flex justify-between">
                <span className="text-muted">Work email &amp; +91 OTP</span>
                <span className="text-cloud">Verified</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-muted">Two-factor authentication (MFA)</span>
                <span className="text-cloud">Authenticator enabled</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-muted">Active sessions</span>
                <span className="text-cloud tabular-nums">2 devices</span>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              className="self-start"
              onClick={() => notify('Other sessions signed out.')}
            >
              Sign out other sessions
            </Button>
          </Card>

          <Card className="flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-md text-cloud">Recent security audit log</h2>
            <div className="divide-y divide-slate font-body text-body-md">
              <div className="py-2 flex justify-between">
                <span className="text-cloud">Role updated: Ananya Kulkarni → Admin</span>
                <span className="font-label text-label-sm text-muted tabular-nums">04 Dec</span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-cloud">GSTIN verified for Kora Foods Pvt. Ltd.</span>
                <span className="font-label text-label-sm text-muted tabular-nums">01 Dec</span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-cloud">MFA enabled by Aarav Mehta</span>
                <span className="font-label text-label-sm text-muted tabular-nums">28 Nov</span>
              </div>
            </div>
          </Card>
        </div>
      ) : null}
    </WorkspaceShell>
  );
}

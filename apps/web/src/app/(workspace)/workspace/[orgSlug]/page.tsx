'use client';

import type { FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2, Plus } from 'lucide-react';
import { PERMISSIONS } from '@hunchlabs/auth';
import {
  Badge,
  Button,
  Card,
  Input,
  Modal,
  Select,
  StatePanel,
  Textarea,
} from '@hunchlabs/ui';
import { WorkspaceShell } from '@/components/workspace-shell';
import { useWorkspace } from '@/hooks/use-workspace';

export default function WorkspaceDashboardPage() {
  const params = useParams<{ orgSlug: string }>();
  const router = useRouter();
  const { snapshot, can, createProject, notify } = useWorkspace();
  const orgSlug = params.orgSlug || 'kora-foods-lab';

  const [emptyDemoMode, setEmptyDemoMode] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [projName, setProjName] = useState('');
  const [projCat, setProjCat] = useState('Food & snacks');
  const [projProblem, setProjProblem] = useState('');
  const [projHypothesis, setProjHypothesis] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const canCreateProject = can(PERMISSIONS.PROJECT_WRITE);
  const activeOrg =
    snapshot.organisations.find((o) => o.slug === orgSlug) ?? snapshot.organisations[0];
  const orgProjects = snapshot.projects.filter(
    (p) => p.organisationId === activeOrg?.id && p.status === 'ACTIVE',
  );
  const orgCampaigns = snapshot.campaigns.filter((c) => c.organisationId === activeOrg?.id);

  function handleCreateProject(e: FormEvent) {
    e.preventDefault();
    if (projName.trim().length < 2 || projProblem.trim().length < 2) {
      setFormError('Please enter a product SKU name and first-batch capital requirement (at least 2 characters).');
      return;
    }
    setFormError(null);
    const created = createProject({
      name: projName.trim(),
      stage: 'IDEA',
      categoryLabel: projCat,
      problemStatement: projProblem.trim(),
      hypothesis: projHypothesis.trim() || undefined,
    });
    setModalOpen(false);
    setProjName('');
    setProjProblem('');
    setProjHypothesis('');
    router.push(`/workspace/${orgSlug}/projects/${created.id}`);
  }

  return (
    <WorkspaceShell
      pageTitle="Overview"
      headerActions={
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setEmptyDemoMode((v) => !v)}
        >
          {emptyDemoMode ? 'View: Populated demo' : 'View: New account empty state'}
        </Button>
      }
    >
      {/* Welcome & CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-cloud">
            Welcome back, {snapshot.session.name.split(' ')[0]}
          </h1>
          <p className="font-body text-body-md text-muted">
            Track active pre-order batches, Assured Batch Capital progress, and whole-order dispatch
            readiness.
          </p>
        </div>
        <Button
          icon={<Plus className="w-4 h-4" aria-hidden="true" />}
          disabled={!canCreateProject}
          title={!canCreateProject ? 'Requires Owner, Admin, or Batch Manager role' : undefined}
          onClick={() => setModalOpen(true)}
        >
          New product SKU
        </Button>
      </div>

      {emptyDemoMode ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
          <Card variant="elevated" redEdge className="lg:col-span-7 flex flex-col gap-gutter-md">
            <Badge tone="neutral" className="self-start">
              Getting started · 0 of 3 steps complete
            </Badge>
            <h2 className="font-headline text-headline-md text-cloud">
              Set up your first pre-order batch
            </h2>
            <p className="font-body text-body-md text-muted">
              Add a product SKU, set unit pre-order value for whole-order dispatch, and lock
              Assured Batch Capital before starting production.
            </p>
            <div className="flex flex-wrap gap-gutter-sm">
              <Button
                disabled={!canCreateProject}
                onClick={() => setModalOpen(true)}
              >
                Create first product SKU
              </Button>
              <Link
                href="/examples"
                className="inline-flex items-center justify-center rounded-full border border-slate bg-obsidian px-gutter-lg py-2.5 font-label text-label-lg text-cloud hover:border-muted"
              >
                Inspect sample batch
              </Link>
            </div>
          </Card>
          <Card className="lg:col-span-5 flex flex-col gap-gutter-sm">
            <h3 className="font-title text-title-md text-cloud">First-batch checklist</h3>
            <ul className="flex flex-col gap-gutter-xs font-body text-body-md text-muted">
              <li>1. Add product SKU &amp; batch MOQ cost</li>
              <li>2. Set pre-order value &amp; whole-order tiers</li>
              <li>3. Preview buyer checkout &amp; open pre-orders</li>
            </ul>
          </Card>
        </div>
      ) : (
        <div className="flex flex-col gap-gutter-xl">
          {/* Low-Credit Alert Banner */}
          {snapshot.availableCredits < 200 ? (
            <div className="rounded-md bg-carbon border border-accent-red/50 p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
              <div className="flex items-center gap-gutter-sm">
                <AlertCircle className="w-5 h-5 text-accent-red shrink-0" aria-hidden="true" />
                <span className="font-body text-body-md text-cloud">
                  Batch credit balance is{' '}
                  <strong className="tabular-nums">{snapshot.availableCredits} credits</strong>. Top
                  up before opening a 200-carton network pre-order batch.
                </span>
              </div>
              <Link
                href={`/workspace/${orgSlug}/billing`}
                className="rounded-full bg-dark-primary text-dark-on-primary px-4 py-2 font-label text-label-sm hover:bg-signal-red"
              >
                Top up credits
              </Link>
            </div>
          ) : null}

          {/* KPI Bento Row */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md items-stretch">
            <div className="lg:col-span-4 rounded-md bg-gradient-to-b from-carbon to-obsidian border border-slate red-edge-top shadow-[0_20px_48px_-14px_rgba(0,0,0,0.9)] overflow-hidden grid grid-cols-2 items-center">
              <img
                src="/images/3d_analytics_prism.jpg"
                alt="3D analytics prism"
                className="w-full h-full object-cover min-h-[140px]"
              />
              <div className="p-gutter-md flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-muted">Active batches</span>
                <span className="font-headline text-headline-md text-cloud tabular-nums">
                  {orgCampaigns.length}
                </span>
                <span className="font-label text-label-sm text-accent-red">
                  Pre-orders &amp; underwriting
                </span>
              </div>
            </div>

            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
              <Card className="flex flex-col justify-between gap-gutter-xs">
                <span className="font-label text-label-sm text-muted">Product SKUs</span>
                <span className="font-headline text-headline-md text-cloud tabular-nums">
                  {orgProjects.length}
                </span>
                <Link
                  href={`/workspace/${orgSlug}/projects`}
                  className="font-label text-label-sm text-accent-red hover:underline"
                >
                  View all SKUs →
                </Link>
              </Card>
              <Card className="flex flex-col justify-between gap-gutter-xs">
                <span className="font-label text-label-sm text-muted">Confirmed pre-orders</span>
                <span className="font-headline text-headline-md text-cloud tabular-nums">
                  {snapshot.monthlyQuotaUsed} / {snapshot.monthlyQuotaLimit}
                </span>
                <span className="font-label text-label-sm text-muted tabular-nums">
                  71.0% Batch Capital locked
                </span>
              </Card>
              <Card className="flex flex-col justify-between gap-gutter-xs">
                <span className="font-label text-label-sm text-muted">Available credits</span>
                <span className="font-headline text-headline-md text-cloud tabular-nums">
                  {snapshot.availableCredits}
                </span>
                <Link
                  href={`/workspace/${orgSlug}/billing`}
                  className="font-label text-label-sm text-accent-red hover:underline"
                >
                  Manage escrow &amp; GST →
                </Link>
              </Card>
            </div>
          </section>

          {/* Active Batches + Batch Readiness Checklist */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
            <Card className="lg:col-span-7 flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <h2 className="font-title text-title-lg text-cloud">Active pre-order batches</h2>
                <Link
                  href={`/workspace/${orgSlug}/campaigns/new`}
                  className="font-label text-label-sm text-accent-red hover:underline"
                >
                  + New pre-order batch
                </Link>
              </div>

              {orgCampaigns.length === 0 ? (
                <StatePanel
                  kind="empty"
                  title="No pre-order batches in this workspace"
                  description="Set up an own-buyer or network-backed pre-order batch to lock Assured Batch Capital."
                  actionLabel="Create batch"
                  actionHref={`/workspace/${orgSlug}/campaigns/new`}
                />
              ) : (
                <div className="flex flex-col gap-gutter-sm">
                  {orgCampaigns.map((camp) => (
                    <div
                      key={camp.id}
                      className="rounded-sm bg-obsidian border border-slate p-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
                    >
                      <div className="flex flex-col gap-gutter-xs">
                        <div className="flex flex-wrap items-center gap-gutter-xs">
                          <span className="font-title text-title-md text-cloud">{camp.name}</span>
                          <Badge
                            tone={
                              camp.status === 'LIVE'
                                ? 'success'
                                : camp.status === 'CHANGES_REQUESTED'
                                  ? 'warning'
                                  : 'neutral'
                            }
                          >
                            {camp.status.replace('_', ' ')}
                          </Badge>
                        </div>
                        <span className="font-label text-label-sm text-muted tabular-nums">
                          {camp.achievedCompletes} / {camp.targetCompletes} whole-order lots ·{' '}
                          {camp.recruitmentSource}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-gutter-xs">
                        <Link
                          href={`/workspace/${orgSlug}/campaigns/${camp.id}/status`}
                          className="rounded-full border border-slate bg-carbon px-3 py-1.5 font-label text-label-sm text-cloud hover:border-muted"
                        >
                          Status
                        </Link>
                        <Link
                          href={`/workspace/${orgSlug}/campaigns/${camp.id}/analytics`}
                          className="rounded-full bg-dark-primary text-dark-on-primary px-3 py-1.5 font-label text-label-sm hover:bg-signal-red"
                        >
                          Batch Capital
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="lg:col-span-5 flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between">
                <h2 className="font-title text-title-lg text-cloud">First-batch readiness</h2>
                <CheckCircle2 className="w-5 h-5 text-accent-red" aria-hidden="true" />
              </div>
              <div className="flex flex-col gap-gutter-sm font-body text-body-md">
                <Link
                  href={`/workspace/${orgSlug}/projects`}
                  className="rounded-sm bg-obsidian border border-slate p-gutter-md hover:border-muted flex items-center justify-between"
                >
                  <span className="text-cloud">1. Define SKU &amp; Batch Capital target</span>
                  <span className="font-label text-label-sm text-accent-red">Done</span>
                </Link>
                <Link
                  href={`/workspace/${orgSlug}/campaigns/${orgCampaigns[0]?.id ?? 'new'}/editor`}
                  className="rounded-sm bg-obsidian border border-slate p-gutter-md hover:border-muted flex items-center justify-between"
                >
                  <span className="text-cloud">2. Lock pre-order value &amp; pack tiers</span>
                  <span className="font-label text-label-sm text-muted">Open editor →</span>
                </Link>
                <Link
                  href={`/workspace/${orgSlug}/reports`}
                  className="rounded-sm bg-obsidian border border-slate p-gutter-md hover:border-muted flex items-center justify-between"
                >
                  <span className="text-cloud">3. Review Batch Ledger &amp; dispatch</span>
                  <span className="font-label text-label-sm text-muted">View ledgers →</span>
                </Link>
              </div>
              <button
                type="button"
                onClick={() => notify('Copied buyer pre-order link for Batch A.')}
                className="rounded-full border border-slate bg-obsidian px-4 py-2 font-label text-label-sm text-cloud hover:border-muted"
              >
                Copy buyer pre-order link
              </button>
            </Card>
          </section>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create product SKU"
        description="Group pre-order batches, Assured Batch Capital goals, pack assets, and dispatch ledgers under one SKU."
      >
        <form onSubmit={handleCreateProject} className="flex flex-col gap-gutter-md" noValidate>
          <Input
            id="dash-cp-name"
            label="Product SKU name"
            required
            placeholder="e.g. Baked Millet Chips (10×60g Box)"
            value={projName}
            onChange={(e) => setProjName(e.target.value)}
          />
          <Select
            id="dash-cp-cat"
            label="Category"
            value={projCat}
            onChange={(e) => setProjCat(e.target.value)}
          >
            <option value="Food & snacks">Food &amp; snacks</option>
            <option value="Beverages">Beverages</option>
            <option value="Beauty & personal care">Beauty &amp; personal care</option>
            <option value="Hardware & Smart Kits">Hardware &amp; Smart Kits</option>
          </Select>
          <Textarea
            id="dash-cp-prob"
            label="First-batch production & MOQ details"
            required
            rows={2}
            placeholder="e.g. First co-packing batch needs ₹2,45,000 Assured Batch Capital for 500 cartons."
            value={projProblem}
            onChange={(e) => setProjProblem(e.target.value)}
          />
          <Input
            id="dash-cp-hyp"
            label="Pre-order value & dispatch goal (optional)"
            placeholder="₹490 per 10-pack carton · Whole-order dispatch 14 days after batch lock"
            value={projHypothesis}
            onChange={(e) => setProjHypothesis(e.target.value)}
          />
          {formError ? (
            <div
              role="alert"
              className="rounded-sm bg-primary-container border border-error p-gutter-sm font-label text-label-sm text-on-primary-container"
            >
              {formError}
            </div>
          ) : null}
          <div className="flex justify-end gap-gutter-sm">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save project</Button>
          </div>
        </form>
      </Modal>
    </WorkspaceShell>
  );
}

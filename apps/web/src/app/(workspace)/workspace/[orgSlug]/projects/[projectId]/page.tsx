'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { PERMISSIONS } from '@hunchlabs/auth';
import { Badge, Button, Card, Modal, StatePanel, Tabs } from '@hunchlabs/ui';
import { WorkspaceShell } from '@/components/workspace-shell';
import { useWorkspace } from '@/hooks/use-workspace';

type DetailTab = 'overview' | 'campaigns' | 'assets' | 'notes' | 'settings';

export default function ProjectDetailPage() {
  const params = useParams<{ orgSlug: string; projectId: string }>();
  const router = useRouter();
  const orgSlug = params.orgSlug || 'kora-foods-lab';
  const projectId = params.projectId;
  const { snapshot, can, archiveProject, createProject, notify } = useWorkspace();

  const [tab, setTab] = useState<DetailTab>('overview');
  const [archiveModalOpen, setArchiveModalOpen] = useState(false);

  const project = snapshot.projects.find((p) => p.id === projectId);
  const projectCampaigns = snapshot.campaigns.filter((c) => c.projectId === projectId);

  if (!project) {
    return (
      <WorkspaceShell pageTitle="Product SKU Detail">
        <StatePanel
          kind="empty"
          title="Product SKU not found"
          description="This SKU may have been moved or belongs to another seller workspace."
          actionLabel="Back to product SKUs"
          actionHref={`/workspace/${orgSlug}/projects`}
        />
      </WorkspaceShell>
    );
  }

  const canWrite = can(PERMISSIONS.PROJECT_WRITE);
  const canArchive = can(PERMISSIONS.PROJECT_ARCHIVE);

  return (
    <WorkspaceShell pageTitle={`Product SKUs / ${project.name}`}>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <Link
            href={`/workspace/${orgSlug}/projects`}
            className="self-start font-label text-label-sm text-accent-red hover:text-cloud"
          >
            ← Back to all SKUs
          </Link>
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-cloud">
              {project.name}
            </h1>
            <Badge tone={project.status === 'ACTIVE' ? 'success' : 'neutral'}>
              {project.status}
            </Badge>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <Button
            variant="secondary"
            size="sm"
            disabled={!canWrite}
            title={!canWrite ? 'Requires Owner, Admin, or Batch Manager role' : undefined}
            onClick={() => {
              const dup = createProject({
                name: `${project.name} (Copy)`,
                stage: project.stage,
                categoryLabel: project.categoryLabel,
                problemStatement: project.problemStatement ?? undefined,
                hypothesis: project.hypothesis ?? undefined,
              });
              router.push(`/workspace/${orgSlug}/projects/${dup.id}`);
            }}
          >
            Duplicate
          </Button>
          <Button
            variant="destructive"
            size="sm"
            disabled={!canArchive || project.status === 'ARCHIVED'}
            title={!canArchive ? 'Requires Owner or Admin role' : undefined}
            onClick={() => setArchiveModalOpen(true)}
          >
            {project.status === 'ARCHIVED' ? 'Archived' : 'Archive'}
          </Button>
        </div>
      </div>

      <Tabs
        ariaLabel="Project sections"
        value={tab}
        onChange={setTab}
        items={[
          { id: 'overview', label: 'Overview' },
          { id: 'campaigns', label: 'Pre-order Batches', count: projectCampaigns.length },
          { id: 'assets', label: 'Pack Assets' },
          { id: 'notes', label: 'Activity / Notes' },
          { id: 'settings', label: 'Settings' },
        ]}
      />

      {tab === 'overview' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
          <Card className="lg:col-span-8 flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-lg text-cloud">
              Batch Capital &amp; Whole-Order Context
            </h2>
            <p className="font-body text-body-md text-muted">
              {project.hypothesis ?? project.problemStatement ?? 'No batch capital target entered yet.'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md pt-gutter-sm">
              <div className="rounded-sm bg-obsidian border border-slate p-gutter-md">
                <span className="font-label text-label-sm text-muted block">Target buyers</span>
                <span className="font-title text-title-md text-cloud">
                  {project.targetCustomer ?? 'Metro D2C & wholesale pre-order buyers'}
                </span>
              </div>
              <div className="rounded-sm bg-obsidian border border-slate p-gutter-md">
                <span className="font-label text-label-sm text-muted block">MOQ &amp; dispatch terms</span>
                <span className="font-title text-title-md text-cloud">
                  {project.competitorContext ?? 'Whole-order dispatch once Batch Capital hits 100%'}
                </span>
              </div>
            </div>
          </Card>

          <Card className="lg:col-span-4 flex flex-col gap-gutter-sm">
            <h3 className="font-title text-title-md text-cloud">Next action</h3>
            <p className="font-body text-body-md text-muted">
              Set up an own-buyer or buyer-network pre-order batch linked to this product SKU.
            </p>
            <Link
              href={`/workspace/${orgSlug}/campaigns/new?projectId=${project.id}`}
              className="mt-gutter-xs inline-flex items-center justify-center rounded-full bg-dark-primary text-dark-on-primary px-gutter-md py-2.5 font-label text-label-lg hover:bg-signal-red"
            >
              Set up pre-order batch
            </Link>
          </Card>
        </div>
      ) : null}

      {tab === 'campaigns' ? (
        <Card className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <h2 className="font-title text-title-lg text-cloud">Pre-order batches</h2>
            <Link
              href={`/workspace/${orgSlug}/campaigns/new?projectId=${project.id}`}
              className="font-label text-label-sm text-accent-red hover:text-cloud"
            >
              + New batch
            </Link>
          </div>
          {projectCampaigns.length === 0 ? (
            <StatePanel
              kind="empty"
              title="No pre-order batches yet"
              description="Start a batch draft to configure pre-order values, dispatch zones, and Assured Batch Capital."
              actionLabel="Set up batch"
              actionHref={`/workspace/${orgSlug}/campaigns/new?projectId=${project.id}`}
            />
          ) : (
            <div className="flex flex-col gap-gutter-sm">
              {projectCampaigns.map((c) => (
                <div
                  key={c.id}
                  className="rounded-sm bg-obsidian border border-slate p-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm"
                >
                  <div>
                    <span className="font-title text-title-md text-cloud block">{c.name}</span>
                    <span className="font-label text-label-sm text-muted tabular-nums">
                      {c.status} · {c.achievedCompletes} / {c.targetCompletes} whole-order commitments
                    </span>
                  </div>
                  <div className="flex gap-gutter-sm">
                    <Link
                      href={`/workspace/${orgSlug}/campaigns/${c.id}/editor`}
                      className="font-label text-label-sm text-cloud underline"
                    >
                      Order Tiers
                    </Link>
                    <Link
                      href={`/workspace/${orgSlug}/campaigns/${c.id}/analytics`}
                      className="font-label text-label-sm text-accent-red underline"
                    >
                      Batch Capital
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : null}

      {tab === 'assets' ? (
        <Card className="flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-lg text-cloud">Uploaded mockups &amp; pack renders</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
            <div className="rounded-sm bg-obsidian border border-slate overflow-hidden">
              <img
                src={project.thumbnailUrl ?? '/images/cat_food_snacks.jpg'}
                alt="Product pack mockup"
                className="w-full h-36 object-cover"
              />
              <div className="p-3 font-label text-label-sm text-cloud">Pouch_Variant_A.jpg</div>
            </div>
          </div>
        </Card>
      ) : null}

      {tab === 'notes' ? (
        <Card className="flex flex-col gap-gutter-sm">
          <h2 className="font-title text-title-lg text-cloud">Activity &amp; Notes</h2>
          <p className="font-body text-body-md text-muted">
            • {project.ownerName} updated pre-order value and Assured Batch Capital terms (
            {project.updatedAt.slice(0, 10)})
          </p>
        </Card>
      ) : null}

      {tab === 'settings' ? (
        <Card className="flex flex-col gap-gutter-sm">
          <h2 className="font-title text-title-lg text-cloud">SKU permissions &amp; settings</h2>
          <p className="font-body text-body-md text-muted">
            Seller Lead: {project.ownerName} · Viewers and Analysts cannot archive or modify SKU
            batch definitions.
          </p>
          <Button
            variant="secondary"
            size="sm"
            className="self-start"
            onClick={() => notify('SKU settings verified.')}
          >
            Verify permissions
          </Button>
        </Card>
      ) : null}

      <Modal
        open={archiveModalOpen}
        onClose={() => setArchiveModalOpen(false)}
        title="Archive this product SKU?"
        description="Archived SKUs become read-only and pause any draft pre-order batches."
        maxWidthClass="max-w-sm"
      >
        <div className="flex items-center justify-end gap-gutter-sm">
          <Button variant="secondary" size="sm" onClick={() => setArchiveModalOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => {
              archiveProject(project.id);
              setArchiveModalOpen(false);
            }}
          >
            Confirm archive
          </Button>
        </div>
      </Modal>
    </WorkspaceShell>
  );
}

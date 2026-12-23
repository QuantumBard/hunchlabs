'use client';

import type { FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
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

export default function ProjectsListPage() {
  const params = useParams<{ orgSlug: string }>();
  const router = useRouter();
  const orgSlug = params.orgSlug || 'kora-foods-lab';
  const { snapshot, can, createProject } = useWorkspace();

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [displayState, setDisplayState] = useState<'normal' | 'empty' | 'error'>('normal');
  const [listMode, setListMode] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [categoryLabel, setCategoryLabel] = useState('Food & snacks');
  const [problemStatement, setProblemStatement] = useState('');
  const [hypothesis, setHypothesis] = useState('');
  const [competitorContext, setCompetitorContext] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const canWrite = can(PERMISSIONS.PROJECT_WRITE);
  const activeOrg =
    snapshot.organisations.find((o) => o.slug === orgSlug) ?? snapshot.organisations[0];

  const projects = snapshot.projects.filter((p) => {
    if (p.organisationId !== activeOrg?.id) return false;
    const matchQuery = p.name.toLowerCase().includes(search.toLowerCase());
    const matchCat = catFilter === 'all' || p.categoryLabel === catFilter;
    const matchStatus = statusFilter === 'all' || p.status === statusFilter;
    return matchQuery && matchCat && matchStatus;
  });

  function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2 || problemStatement.trim().length < 2) {
      setFormError('Product SKU name and first-batch cost requirement are required.');
      return;
    }
    setFormError(null);
    const created = createProject({
      name: name.trim(),
      categoryLabel,
      stage: 'IDEA',
      problemStatement: problemStatement.trim(),
      ...(hypothesis.trim() ? { hypothesis: hypothesis.trim() } : {}),
      ...(competitorContext.trim() ? { competitorContext: competitorContext.trim() } : {}),
    });
    setModalOpen(false);
    setName('');
    setProblemStatement('');
    setHypothesis('');
    setCompetitorContext('');
    router.push(`/workspace/${orgSlug}/projects/${created.id}`);
  }

  return (
    <WorkspaceShell
      pageTitle="Product SKUs"
      headerActions={
        <Button
          size="sm"
          icon={<Plus className="w-4 h-4" aria-hidden="true" />}
          disabled={!canWrite}
          title={!canWrite ? 'Requires Owner, Admin, or Batch Manager role' : undefined}
          onClick={() => setModalOpen(true)}
        >
          New product SKU
        </Button>
      }
    >
      {/* Filter & State Bar */}
      <Card className="p-gutter-md flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md">
        <div className="flex flex-wrap items-center gap-gutter-sm flex-1">
          <div className="flex-1 min-w-[200px]">
            <label htmlFor="proj-search" className="sr-only">
              Search product SKUs
            </label>
            <input
              id="proj-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search product SKUs..."
              className="w-full min-h-[40px] rounded-sm bg-obsidian border border-slate text-cloud px-3 py-2 font-body text-body-md focus:border-accent-red focus:ring-accent-red"
            />
          </div>
          <select
            aria-label="Filter by category"
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="min-h-[40px] rounded-sm bg-obsidian border border-slate text-cloud px-3 py-2 font-label text-label-sm"
          >
            <option value="all">All categories</option>
            <option value="Food & snacks">Food &amp; snacks</option>
            <option value="Beverages">Beverages</option>
            <option value="Beauty & personal care">Beauty &amp; personal care</option>
            <option value="Hardware & Smart Kits">Hardware &amp; Smart Kits</option>
          </select>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[40px] rounded-sm bg-obsidian border border-slate text-cloud px-3 py-2 font-label text-label-sm"
          >
            <option value="all">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="ARCHIVED">Archived</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-xs">
          {(['normal', 'empty', 'error'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setDisplayState(st)}
              className={`rounded-sm border px-2.5 py-1.5 font-label text-label-sm capitalize ${
                displayState === st
                  ? 'border-accent-red bg-obsidian text-cloud'
                  : 'border-slate bg-obsidian text-muted hover:text-cloud'
              }`}
            >
              {st}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setListMode((v) => !v)}
            className="rounded-sm border border-slate bg-obsidian px-3 py-1.5 font-label text-label-sm text-cloud hover:border-muted"
          >
            {listMode ? 'Grid view' : 'List view'}
          </button>
        </div>
      </Card>

      {displayState === 'error' ? (
        <StatePanel
          kind="error"
          title="Could not load product SKUs"
          description="Network timeout while syncing SKU metadata. Your saved batch drafts are safe."
          requestId="req_proj_408"
          actionLabel="Retry"
          onAction={() => setDisplayState('normal')}
        />
      ) : displayState === 'empty' || projects.length === 0 ? (
        <StatePanel
          kind="empty"
          title="No matching product SKUs"
          description="Clear your filters or add a new product SKU for pre-order batching."
          actionLabel={canWrite ? 'Create product SKU' : undefined}
          onAction={canWrite ? () => setModalOpen(true) : undefined}
        />
      ) : (
        <div
          className={
            listMode
              ? 'grid grid-cols-1 gap-gutter-md'
              : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-lg items-stretch'
          }
        >
          {projects.map((proj) => (
            <article
              key={proj.id}
              className="h-full rounded-md bg-gradient-to-b from-carbon to-obsidian border border-slate red-edge-top shadow-[0_20px_48px_-14px_rgba(0,0,0,0.9)] overflow-hidden flex flex-col justify-between gap-gutter-md hover:border-accent-red/60 transition-colors duration-state-change"
            >
              <div>
                {proj.thumbnailUrl && !listMode ? (
                  <img
                    src={proj.thumbnailUrl}
                    alt={proj.name}
                    className="w-full h-36 object-cover"
                  />
                ) : null}
                <div className="p-gutter-lg pb-0 flex flex-col gap-gutter-sm">
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <Badge tone={proj.status === 'ACTIVE' ? 'primary' : 'neutral'}>
                      {proj.status}
                    </Badge>
                    <span className="font-label text-label-sm text-muted">{proj.stage}</span>
                  </div>
                  <Link
                    href={`/workspace/${orgSlug}/projects/${proj.id}`}
                    className="font-title text-title-md text-cloud hover:text-accent-red"
                  >
                    {proj.name}
                  </Link>
                  <p className="font-body text-body-md text-muted">
                    {proj.categoryLabel} · {proj.hypothesis ?? proj.problemStatement ?? 'Batch capital draft'}
                  </p>
                </div>
              </div>
              <div className="px-gutter-lg pb-gutter-lg pt-gutter-md border-t border-slate flex items-center justify-between font-label text-label-sm text-muted">
                <span>Seller Lead: {proj.ownerName}</span>
                <span className="text-cloud tabular-nums">{proj.campaignCount} batches</span>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create product SKU"
      >
        <form onSubmit={handleCreate} className="flex flex-col gap-gutter-md" noValidate>
          <Input
            id="proj-cp-name"
            label="Product SKU name"
            required
            placeholder="e.g. Baked Millet Chips (10×60g Box)"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Select
            id="proj-cp-cat"
            label="Category"
            value={categoryLabel}
            onChange={(e) => setCategoryLabel(e.target.value)}
          >
            <option value="Food & snacks">Food &amp; snacks</option>
            <option value="Beverages">Beverages</option>
            <option value="Beauty & personal care">Beauty &amp; personal care</option>
            <option value="Hardware & Smart Kits">Hardware &amp; Smart Kits</option>
          </Select>
          <Textarea
            id="proj-cp-prob"
            label="First-batch production & Assured Batch Capital requirement"
            required
            rows={2}
            value={problemStatement}
            onChange={(e) => setProblemStatement(e.target.value)}
          />
          <Input
            id="proj-cp-comp"
            label="MOQ & whole-order dispatch window"
            value={competitorContext}
            onChange={(e) => setCompetitorContext(e.target.value)}
          />
          <Input
            id="proj-cp-hyp"
            label="Pre-order value & batch target"
            value={hypothesis}
            onChange={(e) => setHypothesis(e.target.value)}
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

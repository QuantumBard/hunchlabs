'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Lock } from 'lucide-react';
import { PERMISSIONS } from '@hunchlabs/auth';
import { Badge, Button, Card, CheckboxField, Input, Modal, StatePanel } from '@hunchlabs/ui';
import { useWorkspace } from '@/hooks/use-workspace';
import type { ExperimentQuestionBlock, QuestionBlockType } from '@/lib/demo-types';

const PALETTE_TYPES: Array<{ type: QuestionBlockType; label: string }> = [
  { type: 'SHORT_TEXT', label: '+ Delivery note' },
  { type: 'LONG_TEXT', label: '+ Batch instructions' },
  { type: 'SINGLE_CHOICE', label: '+ Dispatch zone' },
  { type: 'MULTIPLE_CHOICE', label: '+ Add-on packs' },
  { type: 'DROPDOWN', label: '+ Hub selector' },
  { type: 'RATING', label: '+ Lead-time acceptance' },
  { type: 'RANKING', label: '+ Flavour priority' },
  { type: 'IMAGE_CHOICE', label: '+ Pack variant' },
  { type: 'PRICE_TEST', label: '+ Pre-order tier (INR)' },
  { type: 'DATE', label: '+ Dispatch window' },
  { type: 'CONSENT', label: '+ Escrow consent' },
];

export default function ExperimentEditorPage() {
  const params = useParams<{ orgSlug: string; campaignId: string }>();
  const orgSlug = params.orgSlug || 'kora-foods-lab';
  const campaignId = params.campaignId;

  const {
    snapshot,
    can,
    updateCampaign,
    publishExperimentVersion,
    cloneDraftVersion,
    notify,
  } = useWorkspace();

  const campaign =
    snapshot.campaigns.find((c) => c.id === campaignId) ?? snapshot.campaigns[0];
  const activeVersion =
    campaign?.versions.find((v) => v.id === campaign.activeVersionId) ?? campaign?.versions[0];

  const [selectedQuestionId, setSelectedQuestionId] = useState<string>(
    activeVersion?.questions[0]?.id ?? '',
  );
  const [previewOpen, setPreviewOpen] = useState(false);

  if (!campaign || !activeVersion) {
    return (
      <div className="min-h-screen bg-obsidian text-cloud p-gutter-lg flex items-center justify-center">
        <StatePanel
          kind="empty"
          title="Order flow not found"
          description="Select a pre-order batch from Product SKUs to edit its whole-order steps."
          actionLabel="Back to SKUs"
          actionHref={`/workspace/${orgSlug}/projects`}
        />
      </div>
    );
  }

  const canPublish = can(PERMISSIONS.CAMPAIGN_PUBLISH);
  const canWrite = can(PERMISSIONS.CAMPAIGN_WRITE);
  const isImmutable = activeVersion.status === 'PUBLISHED';
  const selectedQuestion =
    activeVersion.questions.find((q) => q.id === selectedQuestionId) ?? activeVersion.questions[0];

  function updateQuestions(mutator: (prev: ExperimentQuestionBlock[]) => ExperimentQuestionBlock[]) {
    if (!campaign || !activeVersion || isImmutable || !canWrite) return;
    updateCampaign(campaign.id, (prev) => ({
      ...prev,
      versions: prev.versions.map((v) =>
        v.id === activeVersion.id ? { ...v, questions: mutator(v.questions) } : v,
      ),
    }));
  }

  function handleAddBlock(type: QuestionBlockType, label: string) {
    if (isImmutable || !canWrite) {
      notify('Published batch versions are immutable. Create a new draft version to edit.');
      return;
    }
    const shortId = crypto.randomUUID().slice(0, 8);
    const newId = `q-${shortId}`;
    const cleanLabel = label.replace('+ ', '');
    const hasOptions =
      type === 'SINGLE_CHOICE' || type === 'MULTIPLE_CHOICE' || type === 'PRICE_TEST';
    const newBlock: ExperimentQuestionBlock = {
      id: newId,
      key: `block_${shortId}`,
      type,
      title: `Untitled ${cleanLabel} step`,
      required: true,
      ...(hasOptions
        ? {
            options: [
              { key: 'opt_1', label: 'Option A' },
              { key: 'opt_2', label: 'Option B' },
            ],
          }
        : {}),
    };
    updateQuestions((prev) => [...prev, newBlock]);
    setSelectedQuestionId(newId);
    notify(`Added ${cleanLabel} block.`);
  }

  return (
    <div className="min-h-screen flex flex-col bg-obsidian text-cloud">
      {/* Toolbar */}
      <header className="sticky top-0 z-40 border-b border-slate bg-carbon px-gutter-md md:px-gutter-lg py-2.5 flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex items-center gap-gutter-sm">
          <Link
            href={`/workspace/${orgSlug}/campaigns/${campaign.id}/budget`}
            aria-label="Back to Campaign"
            className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-slate bg-obsidian text-cloud hover:border-muted"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <span className="font-title text-title-md text-cloud">{campaign.name}</span>
              <Badge tone={isImmutable ? 'success' : 'primary'}>
                {activeVersion.versionLabel} ·{' '}
                {isImmutable ? 'Published (Immutable)' : 'Draft'}
              </Badge>
            </div>
            <span className="font-label text-label-sm text-muted">
              Published pre-order terms are immutable · Edits require a new draft version
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <Button variant="secondary" size="sm" onClick={() => setPreviewOpen(true)}>
            Buyer Preview (Mobile)
          </Button>
          {isImmutable ? (
            <Button
              size="sm"
              disabled={!canWrite}
              onClick={() => cloneDraftVersion(campaign.id)}
            >
              Create new draft version
            </Button>
          ) : (
            <Button
              size="sm"
              disabled={!canPublish}
              title={!canPublish ? 'Requires Owner, Admin, or Batch Manager role' : undefined}
              onClick={() => publishExperimentVersion(campaign.id, activeVersion.id)}
            >
              Lock {activeVersion.versionLabel}
            </Button>
          )}
        </div>
      </header>

      {/* 3-Panel Workspace */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
        {/* Left: Block Palette */}
        <aside className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-slate bg-carbon p-gutter-md flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
              Pre-order blocks
            </span>
            {isImmutable ? <Lock className="w-3.5 h-3.5 text-muted" aria-hidden="true" /> : null}
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-1 gap-gutter-xs">
            {PALETTE_TYPES.map((item) => (
              <button
                key={item.type}
                type="button"
                disabled={isImmutable || !canWrite}
                onClick={() => handleAddBlock(item.type, item.label)}
                className="text-left rounded-sm bg-obsidian border border-slate hover:border-muted px-3 py-2 font-label text-label-sm text-cloud disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {item.label}
              </button>
            ))}
          </div>
        </aside>

        {/* Center: Ordered Canvas */}
        <section
          className="lg:col-span-6 p-gutter-md md:p-gutter-lg flex flex-col gap-gutter-md overflow-y-auto"
          aria-label="Experiment canvas"
        >
          {activeVersion.questions.map((q, idx) => {
            const isSelected = q.id === selectedQuestion?.id;
            return (
              <div
                key={q.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedQuestionId(q.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedQuestionId(q.id);
                  }
                }}
                className={`cursor-pointer rounded-md bg-carbon border p-gutter-md flex flex-col gap-gutter-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red ${
                  isSelected ? 'border-accent-red/70 red-edge-top' : 'border-slate hover:border-muted'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <span
                    className={`font-label text-label-sm ${
                      isSelected ? 'text-accent-red' : 'text-muted'
                    }`}
                  >
                    Step {idx + 1} · {q.type.replace('_', ' ')} {q.isScreener ? '(Hub Check)' : ''}
                  </span>
                  {q.skipRuleSummary ? (
                    <Badge tone="neutral">{q.skipRuleSummary}</Badge>
                  ) : null}
                </div>
                <h2 className="font-title text-title-md text-cloud">{q.title}</h2>
                {q.type === 'IMAGE_CHOICE' && q.options ? (
                  <div className="grid grid-cols-2 gap-gutter-sm">
                    {q.options.map((opt) => (
                      <div key={opt.key} className="flex flex-col gap-1">
                        {opt.imageUrl ? (
                          <img
                            src={opt.imageUrl}
                            alt={opt.label}
                            className="w-full h-24 object-cover rounded-sm border border-slate"
                          />
                        ) : null}
                        <span className="font-label text-label-sm text-muted">{opt.label}</span>
                      </div>
                    ))}
                  </div>
                ) : null}
                <p className="font-body text-body-md text-muted">
                  {q.required ? 'Required' : 'Optional'}
                  {q.randomiseOptions ? ' · Randomised options' : ''}
                </p>
              </div>
            );
          })}

          <Card className="bg-obsidian flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-muted">Checkout outcome variants</span>
            <p className="font-body text-body-md text-cloud">
              Serviceable hub: Pre-order escrow locked + receipt · Outside hub: Notify for Batch
              #02 expansion
            </p>
          </Card>
        </section>

        {/* Right: Properties Inspector */}
        <aside className="lg:col-span-3 border-t lg:border-t-0 lg:border-l border-slate bg-carbon p-gutter-md flex flex-col gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs border-b border-slate pb-gutter-sm">
            <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
              Properties
            </span>
            <h2 className="font-title text-title-md text-cloud">
              {selectedQuestion?.title ?? 'Select a block'}
            </h2>
            <span className="font-label text-label-sm text-muted">
              {selectedQuestion?.type.replace('_', ' ')}
            </span>
          </div>

          {selectedQuestion ? (
            <div className="flex flex-col gap-gutter-md">
              <Input
                id="prop-title-input"
                label="Checkout step prompt"
                disabled={isImmutable || !canWrite}
                value={selectedQuestion.title}
                onChange={(e) =>
                  updateQuestions((prev) =>
                    prev.map((q) =>
                      q.id === selectedQuestion.id ? { ...q, title: e.target.value } : q,
                    ),
                  )
                }
              />
              <CheckboxField
                id="prop-req"
                disabled={isImmutable || !canWrite}
                checked={selectedQuestion.required}
                onChange={(e) =>
                  updateQuestions((prev) =>
                    prev.map((q) =>
                      q.id === selectedQuestion.id ? { ...q, required: e.target.checked } : q,
                    ),
                  )
                }
                label="Required step"
              />
              <CheckboxField
                id="prop-rand"
                disabled={isImmutable || !canWrite}
                checked={Boolean(selectedQuestion.randomiseOptions)}
                onChange={(e) =>
                  updateQuestions((prev) =>
                    prev.map((q) =>
                      q.id === selectedQuestion.id
                        ? { ...q, randomiseOptions: e.target.checked }
                        : q,
                    ),
                  )
                }
                label="Shuffle display order"
              />
              <div className="border-t border-slate pt-gutter-md flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-cloud">
                  Whole-order routing rule
                </span>
                <div className="rounded-sm bg-obsidian border border-slate p-gutter-sm font-label text-label-sm text-muted">
                  {selectedQuestion.skipRuleSummary ?? 'Proceed to next pre-order step.'}
                </div>
              </div>
            </div>
          ) : null}
        </aside>
      </main>

      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Buyer pre-order preview (Mobile)"
        maxWidthClass="max-w-md"
      >
        <div className="flex flex-col gap-gutter-md">
          {activeVersion.questions.slice(0, 3).map((q, idx) => (
            <div key={q.id} className="rounded-sm bg-obsidian border border-slate p-gutter-md flex flex-col gap-gutter-sm">
              <span className="font-label text-label-sm text-accent-red">
                Step {idx + 1} of {activeVersion.questions.length}
              </span>
              <p className="font-title text-title-md text-cloud">{q.title}</p>
              {q.options ? (
                <div className="flex flex-col gap-gutter-xs font-body text-body-md">
                  {q.options.map((opt) => (
                    <label
                      key={opt.key}
                      className="flex items-center gap-2 rounded-sm border border-slate p-2.5 text-cloud"
                    >
                      <input type="radio" name={`prev-${q.id}`} className="text-signal-red" />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}

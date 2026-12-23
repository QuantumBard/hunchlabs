'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { PERMISSIONS } from '@hunchlabs/auth';
import type { CampaignStatus } from '@hunchlabs/contracts';
import { Badge, Button, Card, Modal, StatePanel, Textarea } from '@hunchlabs/ui';
import { useWorkspace } from '@/hooks/use-workspace';

const LIFECYCLE_STAGES: CampaignStatus[] = [
  'DRAFT',
  'SUBMITTED',
  'IN_REVIEW',
  'CHANGES_REQUESTED',
  'APPROVED',
  'SCHEDULED',
  'LIVE',
  'PAUSED',
  'COMPLETED',
  'CANCELLED',
];

export default function CampaignStatusPage() {
  const params = useParams<{ orgSlug: string; campaignId: string }>();
  const orgSlug = params.orgSlug || 'kora-foods-lab';
  const campaignId = params.campaignId;
  const { snapshot, can, transitionCampaign, notify } = useWorkspace();

  const campaign =
    snapshot.campaigns.find((c) => c.id === campaignId) ?? snapshot.campaigns[0];

  const [resubmitNote, setResubmitNote] = useState('');
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    desc: string;
    nextStatus: CampaignStatus;
  } | null>(null);

  if (!campaign) {
    return (
      <div className="min-h-screen bg-obsidian text-cloud p-gutter-lg flex items-center justify-center">
        <StatePanel
          kind="empty"
          title="Pre-order batch not found"
          description="Select a batch from Product SKUs to view its underwriting status."
          actionLabel="Back to SKUs"
          actionHref={`/workspace/${orgSlug}/projects`}
        />
      </div>
    );
  }

  const canManage = can(PERMISSIONS.CAMPAIGN_MANAGE);
  const canSubmit = can(PERMISSIONS.CAMPAIGN_SUBMIT);
  const stageIdx = Math.max(0, LIFECYCLE_STAGES.indexOf(campaign.status));
  const progressPct = Math.round(((stageIdx + 1) / LIFECYCLE_STAGES.length) * 100);

  function handleResubmit() {
    if (!campaign) return;
    if (!resubmitNote.trim()) {
      notify('Please summarise the batch updates made for the underwriting reviewer.');
      return;
    }
    transitionCampaign(
      campaign.id,
      'SUBMITTED',
      `Resubmitted for batch underwriting: ${resubmitNote.trim()}`,
    );
    setResubmitNote('');
  }

  return (
    <div className="min-h-screen flex flex-col bg-obsidian text-cloud">
      <header className="sticky top-0 z-40 border-b border-slate bg-carbon/95 backdrop-blur-md px-gutter-md md:px-gutter-xl py-3 flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex items-center gap-gutter-sm">
          <Link
            href={`/workspace/${orgSlug}/projects`}
            aria-label="Back to Projects"
            className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-slate bg-obsidian text-cloud hover:border-muted"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <span className="font-title text-title-md text-cloud">{campaign.name}</span>
              <Badge tone={campaign.status === 'LIVE' ? 'success' : 'primary'}>
                {campaign.status.replace('_', ' ')}
              </Badge>
            </div>
            <span className="font-label text-label-sm text-muted">
              Batch underwriting &amp; whole-order lifecycle controls
            </span>
          </div>
        </div>
        <Link
          href={`/workspace/${orgSlug}/campaigns/${campaign.id}/analytics`}
          className="rounded-full bg-dark-primary text-dark-on-primary px-gutter-md py-2 font-label text-label-sm hover:bg-signal-red"
        >
          View Batch Capital
        </Link>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto p-gutter-md md:p-gutter-xl grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
        <div className="lg:col-span-8 flex flex-col gap-gutter-lg">
          <Card variant="elevated" redEdge className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <h1 className="font-title text-title-lg text-cloud">Pre-order batch lifecycle</h1>
              <span className="font-label text-label-sm text-accent-red tabular-nums">
                Stage {stageIdx + 1} of {LIFECYCLE_STAGES.length}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-obsidian overflow-hidden">
              <div className="h-full bg-dark-primary" style={{ width: `${progressPct}%` }} />
            </div>
            <div className="flex flex-wrap gap-gutter-xs">
              {LIFECYCLE_STAGES.map((st, idx) => {
                const isCurrent = st === campaign.status;
                const isPast = idx < stageIdx;
                return (
                  <span
                    key={st}
                    className={`rounded-full px-3 py-1 font-label text-label-sm ${
                      isCurrent
                        ? 'bg-dark-primary text-dark-on-primary'
                        : isPast
                          ? 'border border-accent-red/40 bg-obsidian text-cloud'
                          : 'border border-slate bg-obsidian text-muted'
                    }`}
                  >
                    {isPast ? '✓ ' : isCurrent ? '● ' : ''}
                    {st.replace('_', ' ')}
                  </span>
                );
              })}
            </div>
          </Card>

          {campaign.status === 'CHANGES_REQUESTED' ? (
            <Card variant="elevated" redEdge className="border-accent-red/60 flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <h2 className="font-title text-title-md text-cloud">
                  Seller-visible underwriting notes
                </h2>
                <span className="font-label text-label-sm text-accent-red">
                  Policy: Carton &amp; dispatch clarity
                </span>
              </div>
              <p className="font-body text-body-md text-muted">
                Please address the items below before resubmitting. Internal underwriting routing
                notes are hidden.
              </p>
              <ul className="flex flex-col gap-gutter-sm">
                {campaign.reviewerNotes.map((note) => (
                  <li
                    key={note}
                    className="rounded-sm bg-obsidian border border-slate p-gutter-md font-body text-body-md text-cloud"
                  >
                    {note}
                  </li>
                ))}
              </ul>
              <Textarea
                id="resubmit-note"
                label="Summary of updates for reviewer"
                required
                rows={2}
                placeholder="Updated master-carton spec and 14-day dispatch terms..."
                value={resubmitNote}
                onChange={(e) => setResubmitNote(e.target.value)}
              />
              <Button
                className="self-start"
                disabled={!canSubmit}
                onClick={handleResubmit}
              >
                Resubmit for underwriting
              </Button>
            </Card>
          ) : null}

          <Card className="flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-lg text-cloud">Live batch controls</h2>
            <p className="font-body text-body-md text-muted">
              Pausing stops new buyer reservations immediately while keeping existing escrow
              commitments safe on the batch ledger.
            </p>
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <Button
                variant="secondary"
                size="sm"
                disabled={!canManage || campaign.status !== 'LIVE'}
                title={campaign.status !== 'LIVE' ? 'Available when batch is LIVE' : undefined}
                onClick={() =>
                  setConfirmAction({
                    title: 'Pause pre-order batch',
                    desc: 'New buyer reservations will pause immediately while confirmed escrow orders remain locked.',
                    nextStatus: 'PAUSED',
                  })
                }
              >
                Pause
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!canManage || campaign.status !== 'PAUSED'}
                title={campaign.status !== 'PAUSED' ? 'Available when batch is PAUSED' : undefined}
                onClick={() =>
                  setConfirmAction({
                    title: 'Resume pre-order batch',
                    desc: 'Re-opens buyer pre-orders up to the approved Assured Batch Capital target.',
                    nextStatus: 'LIVE',
                  })
                }
              >
                Resume
              </Button>
              <Button
                variant="destructive"
                size="sm"
                disabled={
                  !canManage || (campaign.status !== 'LIVE' && campaign.status !== 'PAUSED')
                }
                onClick={() =>
                  setConfirmAction({
                    title: 'Close batch & generate manifest',
                    desc: 'Locks the pre-order batch and generates your whole-order dispatch manifest.',
                    nextStatus: 'COMPLETED',
                  })
                }
              >
                Lock &amp; close batch
              </Button>
            </div>
          </Card>
        </div>

        <aside className="lg:col-span-4 rounded-md bg-carbon border border-slate p-gutter-lg flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-lg text-cloud">Activity history</h2>
          <div className="flex flex-col gap-gutter-md font-body text-body-md">
            {campaign.activity.map((entry) => (
              <div
                key={entry.id}
                className={`border-l-2 pl-gutter-md ${
                  entry.highlight ? 'border-signal-red' : 'border-slate'
                }`}
              >
                <span
                  className={`font-label text-label-sm block ${
                    entry.highlight ? 'text-accent-red' : 'text-muted'
                  }`}
                >
                  {entry.timestampLabel}
                </span>
                <span className={entry.highlight ? 'text-cloud' : 'text-muted'}>
                  {entry.message}
                </span>
              </div>
            ))}
          </div>
        </aside>
      </main>

      <Modal
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        title={confirmAction?.title ?? 'Confirm action'}
        description={confirmAction?.desc}
        maxWidthClass="max-w-sm"
      >
        <div className="flex items-center justify-end gap-gutter-sm">
          <Button variant="secondary" size="sm" onClick={() => setConfirmAction(null)}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={() => {
              if (confirmAction) {
                transitionCampaign(
                  campaign.id,
                  confirmAction.nextStatus,
                  `Transitioned to ${confirmAction.nextStatus}.`,
                );
              }
              setConfirmAction(null);
            }}
          >
            Confirm
          </Button>
        </div>
      </Modal>
    </div>
  );
}

'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, UploadCloud } from 'lucide-react';
import { PERMISSIONS } from '@hunchlabs/auth';
import { Badge, Button, Card, CheckboxField, StatePanel, formatInrMinor } from '@hunchlabs/ui';
import { useWorkspace } from '@/hooks/use-workspace';
import { computeCampaignEstimateInr } from '@/lib/mock-service';

export default function AssetsBudgetPreviewPage() {
  const params = useParams<{ orgSlug: string; campaignId: string }>();
  const router = useRouter();
  const orgSlug = params.orgSlug || 'kora-foods-lab';
  const campaignId = params.campaignId;
  const { snapshot, can, updateCampaign, transitionCampaign, notify } = useWorkspace();

  const campaign =
    snapshot.campaigns.find((c) => c.id === campaignId) ?? snapshot.campaigns[0];
  const [spendConfirmed, setSpendConfirmed] = useState(false);

  if (!campaign) {
    return (
      <div className="min-h-screen bg-obsidian text-cloud p-gutter-lg flex items-center justify-center">
        <StatePanel
          kind="empty"
          title="Pre-order batch not found"
          description="Select a batch from Product SKUs to review assets and escrow."
          actionLabel="Back to SKUs"
          actionHref={`/workspace/${orgSlug}/projects`}
        />
      </div>
    );
  }

  const canSubmit = can(PERMISSIONS.CAMPAIGN_SUBMIT);
  const estimate = computeCampaignEstimateInr(campaign);
  const shortCredits = Math.max(0, estimate.requiredCredits - snapshot.availableCredits);
  const canSubmitNow = canSubmit && spendConfirmed && campaign.rightsDeclared && shortCredits === 0;

  function handleRetryAsset(assetId: string) {
    if (!campaign) return;
    updateCampaign(campaign.id, (prev) => ({
      ...prev,
      assets: prev.assets.map((a) => {
        if (a.id !== assetId) return a;
        const { errorMessage: _removed, ...rest } = a;
        void _removed;
        return { ...rest, scanStatus: 'CLEAN' as const };
      }),
    }));
    notify('Asset upload retried and scan passed.');
  }

  function handleRemoveAsset(assetId: string) {
    if (!campaign) return;
    updateCampaign(campaign.id, (prev) => ({
      ...prev,
      assets: prev.assets.filter((a) => a.id !== assetId),
    }));
  }

  function handleSubmitModeration() {
    if (!campaign || !canSubmitNow) return;
    if (campaign.status === 'DRAFT' || campaign.status === 'CHANGES_REQUESTED') {
      transitionCampaign(
        campaign.id,
        'SUBMITTED',
        'Submitted for batch underwriting review with confirmed INR escrow budget.',
      );
    }
    router.push(`/workspace/${orgSlug}/campaigns/${campaign.id}/status`);
  }

  return (
    <div className="min-h-screen flex flex-col bg-obsidian text-cloud">
      <header className="sticky top-0 z-40 border-b border-slate bg-carbon/95 backdrop-blur-md px-gutter-md md:px-gutter-xl py-3 flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex items-center gap-gutter-sm">
          <Link
            href={`/workspace/${orgSlug}/campaigns/${campaign.id}/audience`}
            aria-label="Back to Audience"
            className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-slate bg-obsidian text-cloud hover:border-muted"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          </Link>
          <div>
            <span className="font-title text-title-md text-cloud block">
              Assets, Escrow &amp; Buyer Preview
            </span>
            <span className="font-label text-label-sm text-muted">
              {campaign.name} · {campaign.status}
            </span>
          </div>
        </div>
        <Link
          href={`/workspace/${orgSlug}/campaigns/${campaign.id}/status`}
          className="rounded-full border border-slate bg-obsidian px-gutter-md py-2 font-label text-label-sm text-cloud hover:border-muted"
        >
          View underwriting status
        </Link>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto p-gutter-md md:p-gutter-xl grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
        <div className="lg:col-span-7 flex flex-col gap-gutter-lg">
          <Card className="flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <h1 className="font-title text-title-lg text-cloud">Product &amp; carton assets</h1>
              <span className="font-label text-label-sm text-muted">JPG, PNG, MP4, PDF · Max 25 MB</span>
            </div>

            <label className="rounded-md border border-dashed border-slate bg-obsidian p-gutter-lg text-center flex flex-col items-center gap-gutter-xs cursor-pointer hover:border-muted">
              <input
                type="file"
                accept="image/*,video/mp4,application/pdf"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  updateCampaign(campaign.id, (prev) => ({
                    ...prev,
                    assets: [
                      ...prev.assets,
                      {
                        id: `asset-${Date.now()}`,
                        fileName: file.name,
                        sizeLabel: `${(file.size / (1024 * 1024)).toFixed(1)} MB · Uploaded`,
                        kind: 'IMAGE',
                        scanStatus: 'CLEAN',
                      },
                    ],
                  }));
                  notify(`Attached ${file.name}.`);
                }}
              />
              <UploadCloud className="w-7 h-7 text-accent-red" aria-hidden="true" />
              <span className="font-title text-title-md text-cloud">
                Upload pack mockups, spec sheets, or carton renders
              </span>
              <span className="font-label text-label-sm text-muted">
                Supports mobile camera/gallery selection
              </span>
            </label>

            {campaign.assets.map((asset) =>
              asset.scanStatus === 'FAILED' ? (
                <div
                  key={asset.id}
                  className="rounded-sm bg-primary-container/50 border border-error p-gutter-md flex items-center justify-between gap-gutter-md"
                >
                  <div>
                    <span className="font-title text-title-md text-cloud block">
                      {asset.fileName}
                    </span>
                    <span className="font-label text-label-sm text-on-primary-container">
                      {asset.errorMessage ?? 'Upload failed'}
                    </span>
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => handleRetryAsset(asset.id)}>
                    Retry
                  </Button>
                </div>
              ) : (
                <div
                  key={asset.id}
                  className="rounded-sm bg-obsidian border border-slate p-gutter-md flex items-center justify-between gap-gutter-md"
                >
                  <div className="flex items-center gap-gutter-md">
                    {asset.previewUrl ? (
                      <img
                        src={asset.previewUrl}
                        alt={asset.fileName}
                        className="w-14 h-10 object-cover rounded-sm border border-slate"
                      />
                    ) : null}
                    <div>
                      <span className="font-title text-title-md text-cloud block">
                        {asset.fileName}
                      </span>
                      <span className="font-label text-label-sm text-muted tabular-nums">
                        {asset.sizeLabel} · Scan clean
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveAsset(asset.id)}
                    className="font-label text-label-sm text-muted hover:text-accent-red"
                  >
                    Remove
                  </button>
                </div>
              ),
            )}

            <CheckboxField
              id="rights-check"
              checked={campaign.rightsDeclared}
              onChange={(e) =>
                updateCampaign(campaign.id, (prev) => ({
                  ...prev,
                  rightsDeclared: e.target.checked,
                }))
              }
              label="I declare that I hold rights to manufacture and dispatch this product SKU and display these pack specs to pre-order buyers."
            />
          </Card>

          {/* Buyer Preview */}
          <Card variant="elevated" redEdge className="flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <h2 className="font-title text-title-lg text-cloud">Buyer-facing pre-order preview</h2>
              <span className="font-label text-label-sm text-muted tabular-nums">
                Checkout time: ~{campaign.estimatedMinutes} min
              </span>
            </div>
            <div className="rounded-md bg-obsidian border border-slate p-gutter-lg flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between border-b border-slate pb-gutter-sm">
                <span className="font-label text-label-sm text-accent-red">
                  Batch capital &amp; dispatch disclosure
                </span>
                <span className="font-label text-label-sm text-muted">
                  {campaign.incentivePerCompleteMinor > 0
                    ? `Protection reserve: ${formatInrMinor(campaign.incentivePerCompleteMinor)}/slot`
                    : 'Direct seller pre-order link'}
                </span>
              </div>
              <p className="font-body text-body-md text-muted">
                You are reserving units in a first-batch whole-order pre-order. Commitments remain
                protected in escrow until the seller reaches 100% Assured Batch Capital for
                production and whole-order dispatch.
              </p>
              <Link
                href={`/studies/study-millet-60g`}
                className="self-start font-label text-label-sm text-accent-red underline"
              >
                Open live buyer pre-order flow →
              </Link>
            </div>
          </Card>
        </div>

        {/* Budget & Spend Confirmation */}
        <aside className="lg:col-span-5 rounded-md bg-carbon border border-slate red-edge-top p-gutter-lg flex flex-col gap-gutter-md lg:sticky lg:top-24">
          <div className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-title text-title-lg text-cloud">Escrow &amp; credit breakdown</h2>
            <Badge tone="neutral">{campaign.recruitmentSource}</Badge>
          </div>

          <div className="divide-y divide-slate font-body text-body-md">
            <div className="py-2.5 flex justify-between">
              <span className="text-muted">
                Buyer protection reserve ({campaign.targetCompletes} ×{' '}
                {formatInrMinor(campaign.incentivePerCompleteMinor)})
              </span>
              <span className="text-cloud tabular-nums">
                {formatInrMinor(estimate.incentiveMinor)}
              </span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span className="text-muted">Buyer verification &amp; dispatch QA</span>
              <span className="text-cloud tabular-nums">
                {formatInrMinor(estimate.panelRecruitmentMinor)}
              </span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span className="text-muted">Batch setup fee</span>
              <span className="text-cloud tabular-nums">
                {formatInrMinor(estimate.serviceFeeMinor)}
              </span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span className="text-muted">GST (18%)</span>
              <span className="text-cloud tabular-nums">{formatInrMinor(estimate.gstMinor)}</span>
            </div>
            <div className="py-3 flex justify-between font-title text-title-md">
              <span className="text-cloud">Total payable</span>
              <span className="text-cloud tabular-nums">{formatInrMinor(estimate.totalMinor)}</span>
            </div>
          </div>

          <div className="rounded-sm bg-obsidian border border-slate p-gutter-md flex items-center justify-between">
            <span className="font-label text-label-sm text-muted">Available workspace credits</span>
            <span className="font-title text-title-md text-accent-red tabular-nums">
              {snapshot.availableCredits} credits
            </span>
          </div>

          {shortCredits > 0 ? (
            <div className="rounded-sm bg-primary-container/60 border border-error p-gutter-md font-body text-body-md text-on-primary-container">
              Balance insufficient for full batch opening (short by {shortCredits} credits). Top up
              credits or adjust MOQ before final submission.
            </div>
          ) : null}

          <CheckboxField
            id="spend-confirm"
            checked={spendConfirmed}
            onChange={(e) => setSpendConfirmed(e.target.checked)}
            label="I explicitly confirm this escrow & fee breakdown and authorise credit deduction upon batch underwriting approval."
          />

          <div className="flex flex-col gap-gutter-sm">
            {shortCredits > 0 ? (
              <Link
                href={`/workspace/${orgSlug}/billing`}
                className="w-full inline-flex items-center justify-center rounded-full bg-dark-primary text-dark-on-primary px-gutter-lg py-3 font-label text-label-lg hover:bg-signal-red"
              >
                Top up credits / Manage escrow
              </Link>
            ) : null}
            <Button
              disabled={!canSubmitNow}
              title={
                !canSubmit
                  ? 'Requires Owner, Admin, or Batch Manager role'
                  : shortCredits > 0
                    ? 'Insufficient credits'
                    : !spendConfirmed
                      ? 'Confirm escrow breakdown checkbox above'
                      : undefined
              }
              onClick={handleSubmitModeration}
              className="w-full"
            >
              {shortCredits > 0
                ? 'Submit for underwriting (Top-up required)'
                : 'Submit for underwriting'}
            </Button>
          </div>
        </aside>
      </main>
    </div>
  );
}

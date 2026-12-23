'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { PERMISSIONS } from '@hunchlabs/auth';
import { Badge, Button, Card, StatePanel, formatInrMinor } from '@hunchlabs/ui';
import { WorkspaceShell } from '@/components/workspace-shell';
import { useWorkspace } from '@/hooks/use-workspace';

type PaymentBannerState = 'succeeded' | 'pending' | 'failed' | 'refunded' | 'disputed';

const PACK_OPTIONS = [
  { credits: 100, subtotalMinor: 750000, label: '100 pre-order batch credits (₹7,500)' },
  { credits: 250, subtotalMinor: 1750000, label: '250 pre-order batch credits (₹17,500)' },
] as const;

export default function BillingPage() {
  const params = useParams<{ orgSlug: string }>();
  const orgSlug = params.orgSlug || 'kora-foods-lab';
  const { snapshot, can, topUpCredits, notify } = useWorkspace();

  const [paymentState, setPaymentState] = useState<PaymentBannerState>('succeeded');
  const [selectedCredits, setSelectedCredits] = useState<number>(100);

  if (!can(PERMISSIONS.BILLING_READ)) {
    return (
      <WorkspaceShell pageTitle="Escrow & Credits">
        <StatePanel
          kind="permission"
          title="Owner or Admin role required"
          description="Your current role cannot view workspace escrow, batch credits, or GST invoices."
          actionLabel="Back to overview"
          actionHref={`/workspace/${orgSlug}`}
        />
      </WorkspaceShell>
    );
  }

  const canManageBilling = can(PERMISSIONS.BILLING_MANAGE);
  const selectedPack = PACK_OPTIONS.find((p) => p.credits === selectedCredits) ?? PACK_OPTIONS[0];
  const gstMinor = Math.round(selectedPack.subtotalMinor * 0.18);
  const totalMinor = selectedPack.subtotalMinor + gstMinor;

  const bannerCopy: Record<PaymentBannerState, string> = {
    succeeded: 'Latest transaction (INV-2026-0842) confirmed by hosted payment provider.',
    pending:
      'Payment pending provider webhook confirmation. Credits issue automatically once settled.',
    failed: 'Payment attempt failed (bank authorisation declined). No duplicate charge was created.',
    refunded: 'Refund of ₹8,850 processed to original payment method (5–7 business days).',
    disputed: 'Chargeback dispute open for review; affected credits are temporarily held.',
  };

  return (
    <WorkspaceShell pageTitle="Escrow & Credits">
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-md border-b border-slate pb-gutter-lg">
        <div>
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-md text-cloud">
            Batch escrow, credits &amp; GST invoices
          </h1>
          <p className="font-body text-body-md text-muted">
            Batch setup credits, buyer protection escrow, Assured Batch Capital holds, and platform
            fees stay explicitly separated.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-xs">
          <span className="font-label text-label-sm text-muted">Payment state:</span>
          {(['succeeded', 'pending', 'failed', 'refunded', 'disputed'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setPaymentState(st)}
              className={`rounded-full border px-3 py-1 font-label text-label-sm capitalize ${
                paymentState === st
                  ? 'border-accent-red bg-obsidian text-cloud'
                  : 'border-slate bg-carbon text-muted hover:text-cloud'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </section>

      <Card className="p-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm">
          <ShieldCheck className="w-5 h-5 text-accent-red shrink-0" aria-hidden="true" />
          <span className="font-body text-body-md text-cloud">{bannerCopy[paymentState]}</span>
        </div>
        {paymentState === 'failed' ? (
          <Button size="sm" onClick={() => setPaymentState('pending')}>
            Retry payment
          </Button>
        ) : null}
      </Card>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        <div className="lg:col-span-7 flex flex-col gap-gutter-lg">
          <Card variant="elevated" redEdge className="p-0 overflow-hidden flex flex-col">
            <img
              src="/images/3d_credits_coin.jpg"
              alt="3D stacked obsidian research credit tokens"
              className="w-full h-32 object-cover"
            />
            <div className="p-gutter-lg flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <div>
                  <h2 className="font-title text-title-md text-cloud">
                    Pay-Per-Batch + Escrow Workspace
                  </h2>
                  <span className="font-label text-label-sm text-muted">
                    No mandatory subscription · Optional batch credit packs
                  </span>
                </div>
                <Badge tone="success">Active</Badge>
              </div>

              <div className="flex flex-col gap-gutter-xs">
                <div className="flex justify-between font-label text-label-sm">
                  <span className="text-muted">Monthly pre-order slot quota</span>
                  <span className="text-cloud tabular-nums">
                    {snapshot.monthlyQuotaUsed} / {snapshot.monthlyQuotaLimit} used
                  </span>
                </div>
                <div className="h-2 rounded-full bg-obsidian overflow-hidden">
                  <div
                    className="h-full bg-dark-primary"
                    style={{
                      width: `${Math.min(100, Math.round((snapshot.monthlyQuotaUsed / snapshot.monthlyQuotaLimit) * 100))}%`,
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm pt-gutter-xs">
                <div className="rounded-sm bg-obsidian border border-slate p-gutter-md">
                  <span className="font-label text-label-sm text-muted block">Batch credits</span>
                  <span className="font-title text-title-md text-cloud tabular-nums">
                    {snapshot.availableCredits} credits
                  </span>
                </div>
                <div className="rounded-sm bg-obsidian border border-slate p-gutter-md">
                  <span className="font-label text-label-sm text-muted block">
                    Buyer protection escrow
                  </span>
                  <span className="font-title text-title-md text-cloud tabular-nums">
                    {formatInrMinor(snapshot.incentiveEscrowMinor)}
                  </span>
                </div>
                <div className="rounded-sm bg-obsidian border border-slate p-gutter-md">
                  <span className="font-label text-label-sm text-muted block">
                    Platform fee (MTD)
                  </span>
                  <span className="font-title text-title-md text-cloud tabular-nums">
                    {formatInrMinor(snapshot.platformFeeMtdMinor)}
                  </span>
                </div>
              </div>
            </div>
          </Card>

          <Card className="flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <h2 className="font-title text-title-md text-cloud">Credit ledger</h2>
              <span className="font-label text-label-sm text-muted">Append-only entries</span>
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate font-label text-label-sm text-muted">
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Amount</th>
                    <th className="py-2 pr-3">Balance</th>
                    <th className="py-2 pr-3">Reference</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate font-body text-body-md">
                  {snapshot.creditLedger.map((row) => (
                    <tr key={row.id}>
                      <td className="py-2.5 pr-3 text-muted tabular-nums">{row.dateLabel}</td>
                      <td className="py-2.5 pr-3 text-cloud">{row.type}</td>
                      <td
                        className={`py-2.5 pr-3 tabular-nums ${
                          row.amountCredits < 0 ? 'text-accent-red' : 'text-cloud'
                        }`}
                      >
                        {row.amountCredits > 0 ? `+${row.amountCredits}` : row.amountCredits}
                      </td>
                      <td className="py-2.5 pr-3 text-cloud tabular-nums">{row.balanceAfter}</td>
                      <td className="py-2.5 pr-3 text-muted">{row.reference}</td>
                      <td className="py-2.5 text-cloud">{row.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="md:hidden flex flex-col gap-gutter-sm">
              {snapshot.creditLedger.map((row) => (
                <div
                  key={row.id}
                  className="rounded-sm bg-obsidian border border-slate p-gutter-md flex justify-between items-center"
                >
                  <div>
                    <span className="font-title text-title-md text-cloud block">
                      {row.type} · {row.reference}
                    </span>
                    <span className="font-label text-label-sm text-muted">
                      {row.dateLabel} · {row.status}
                    </span>
                  </div>
                  <div className="text-right">
                    <span
                      className={`font-title text-title-md tabular-nums block ${
                        row.amountCredits < 0 ? 'text-accent-red' : 'text-cloud'
                      }`}
                    >
                      {row.amountCredits > 0 ? `+${row.amountCredits}` : row.amountCredits}
                    </span>
                    <span className="font-label text-label-sm text-muted tabular-nums">
                      Bal: {row.balanceAfter}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <aside className="lg:col-span-5 flex flex-col gap-gutter-lg">
          <Card redEdge className="flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-md text-cloud">Top up batch credits</h2>
            <select
              aria-label="Credit pack"
              value={selectedCredits}
              onChange={(e) => setSelectedCredits(Number(e.target.value))}
              className="w-full min-h-[44px] rounded-sm bg-obsidian border border-slate text-cloud px-3 py-2 font-body text-body-md"
            >
              {PACK_OPTIONS.map((p) => (
                <option key={p.credits} value={p.credits}>
                  {p.label}
                </option>
              ))}
            </select>

            <div className="divide-y divide-slate font-body text-body-md">
              <div className="py-2 flex justify-between">
                <span className="text-muted">Credit pack subtotal</span>
                <span className="text-cloud tabular-nums">
                  {formatInrMinor(selectedPack.subtotalMinor)}
                </span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-muted">GST (18%)</span>
                <span className="text-cloud tabular-nums">{formatInrMinor(gstMinor)}</span>
              </div>
              <div className="py-2.5 flex justify-between font-title text-title-md">
                <span className="text-cloud">Total payable (INR)</span>
                <span className="text-cloud tabular-nums">{formatInrMinor(totalMinor)}</span>
              </div>
            </div>

            <Button
              disabled={!canManageBilling}
              title={!canManageBilling ? 'Requires Owner or Admin role' : undefined}
              onClick={() => topUpCredits(selectedPack.credits, selectedPack.subtotalMinor)}
              className="w-full"
            >
              Simulate hosted checkout (+{selectedPack.credits} credits)
            </Button>
            <p className="font-label text-label-sm text-muted">
              Card and UPI details are never stored in HunchLabs. Credits issue only after
              signature-verified webhook confirmation with idempotency keys.
            </p>
          </Card>

          <Card className="flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-md text-cloud">GST invoices</h2>
            <div className="divide-y divide-slate">
              {snapshot.invoices.map((inv) => (
                <div key={inv.id} className="py-3 flex items-center justify-between gap-gutter-sm">
                  <div>
                    <span className="font-title text-title-md text-cloud block tabular-nums">
                      {inv.invoiceNumber}
                    </span>
                    <span className="font-label text-label-sm text-muted tabular-nums">
                      {inv.dateLabel} · {formatInrMinor(inv.subtotalMinor)} +{' '}
                      {formatInrMinor(inv.gstMinor)} GST · {inv.status}
                    </span>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => notify(`Downloading GST tax invoice ${inv.invoiceNumber} (PDF).`)}
                  >
                    PDF
                  </Button>
                </div>
              ))}
            </div>
            <p className="font-label text-label-sm text-muted">GSTIN on file: {snapshot.gstin}</p>
          </Card>
        </aside>
      </section>
    </WorkspaceShell>
  );
}

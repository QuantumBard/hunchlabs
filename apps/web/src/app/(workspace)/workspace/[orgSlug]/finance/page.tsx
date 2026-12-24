'use client';

import { useState } from 'react';
import type { BatchDto, BatchStatementDto, PayoutDto, PlatformInvoiceDto, TaxWithholdingDto } from '@hunchlabs/contracts';
import type { Paginated } from '@hunchlabs/api-client';
import { Button, Money, Select, StatePanel, StatusBadge, Tabs, formatBpsPercent, humaniseEnum } from '@hunchlabs/ui';
import { WorkspaceShell } from '@/components/workspace-shell';
import { DataTable, Facts, QueryState, Section } from '@/components/seller/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { formatIstDate } from '@/lib/public-data/format';

type TabId = 'payouts' | 'statements' | 'invoices' | 'tax';

const PAYOUT_TYPE_LABELS: Record<PayoutDto['type'], string> = {
  PRODUCTION_ADVANCE: 'Advance at goal met',
  DISPATCH_RELEASE: 'On dispatch',
  HOLDBACK_RELEASE: 'After delivery',
};

function Payouts() {
  const { api, orgSlug } = useSellerOrg();
  const [cursor, setCursor] = useState<string | null>(null);
  const payouts = useApiQuery<Paginated<PayoutDto>>(`payouts:${orgSlug}:${cursor ?? ''}`, (signal) => api.finance.payouts({ limit: 25, ...(cursor ? { cursor } : {}) }, { signal }));
  return (
    <QueryState query={payouts} loadingLabel="Loading payouts">
      {(page) => (
        <div className="flex flex-col gap-gutter-sm">
          <DataTable
            caption="Payouts"
            columns={['Stage', 'Gross', 'Fees and taxes', 'Net', 'Status', 'Date']}
            empty="No payouts yet. Payouts start when a batch meets its goal and you ship."
            rows={page.items.map((payout) => ({
              key: payout.id,
              cells: [
                PAYOUT_TYPE_LABELS[payout.type],
                <Money key="g" minor={payout.grossMinor} />,
                <Money key="f" minor={-(payout.commissionMinor + payout.gstOnCommissionMinor + payout.tcsMinor + payout.tdsMinor)} signed />,
                <Money key="n" minor={payout.netMinor} />,
                <StatusBadge key="s" kind="payout" status={payout.status} />,
                formatIstDate(payout.releasedAt ?? payout.scheduledFor ?? payout.createdAt),
              ],
            }))}
          />
          {page.page.hasMore && page.page.nextCursor ? (
            <div>
              <Button size="sm" variant="secondary" onClick={() => setCursor(page.page.nextCursor)}>
                Next page
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </QueryState>
  );
}

function Statements() {
  const { api, orgSlug } = useSellerOrg();
  const batches = useApiQuery<Paginated<BatchDto>>(`batches-finance:${orgSlug}`, (signal) => api.batches.batches({ limit: 100 }, { signal }));
  const [batchId, setBatchId] = useState('');
  const statement = useApiQuery<BatchStatementDto>(batchId ? `statement:${orgSlug}:${batchId}` : null, (signal) => api.finance.statement(batchId, { signal }));
  const eligible = (batches.data?.items ?? []).filter((batch) => !['DRAFT', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED', 'SCHEDULED'].includes(batch.status));
  return (
    <div className="flex flex-col gap-gutter-md">
      <Select id="stmt-batch" label="Batch" value={batchId} onChange={(e) => setBatchId(e.target.value)} className="max-w-sm">
        <option value="">Choose a batch…</option>
        {eligible.map((batch) => (
          <option key={batch.id} value={batch.id}>
            Batch #{batch.number} ({humaniseEnum(batch.status)})
          </option>
        ))}
      </Select>
      {batchId ? (
        <QueryState query={statement} loadingLabel="Loading statement">
          {(data) => (
            <div className="flex flex-col gap-gutter-md">
              <Facts
                items={[
                  { label: 'Collected from buyers', value: <Money minor={data.grossCapturedMinor} /> },
                  { label: 'Refunded', value: <Money minor={data.refundedMinor} /> },
                  { label: 'Net goods value', value: <Money minor={data.netGoodsMinor} /> },
                  { label: `Commission (${formatBpsPercent(data.commissionBps)})`, value: <Money minor={data.commissionMinor} /> },
                  { label: 'GST on commission', value: <Money minor={data.gstOnCommissionMinor} /> },
                  { label: 'TCS', value: <Money minor={data.tcsMinor} /> },
                  { label: 'TDS', value: <Money minor={data.tdsMinor} /> },
                  { label: 'Fee credit applied', value: <Money minor={data.feeCreditAppliedMinor} /> },
                  { label: 'Paid out so far', value: <Money minor={data.releasedMinor} /> },
                  { label: 'Still held by our payment partner', value: <Money minor={data.onHoldMinor} /> },
                ]}
              />
              <p className="font-label text-label-sm text-muted">Generated {formatIstDate(data.generatedAt)}.</p>
            </div>
          )}
        </QueryState>
      ) : null}
    </div>
  );
}

function Invoices() {
  const { api, orgSlug } = useSellerOrg();
  const invoices = useApiQuery<Paginated<PlatformInvoiceDto>>(`platform-invoices:${orgSlug}`, (signal) => api.finance.platformInvoices({ limit: 50 }, { signal }));
  return (
    <QueryState query={invoices} loadingLabel="Loading invoices">
      {(page) => (
        <DataTable
          caption="HunchLabs invoices"
          columns={['Invoice', 'Taxable', 'GST', 'Total', 'Issued']}
          empty="No invoices yet. We invoice our commission when a payout is made."
          rows={page.items.map((invoice) => ({
            key: invoice.id,
            cells: [invoice.number, <Money key="t" minor={invoice.taxableMinor} />, <Money key="g" minor={invoice.gstMinor} />, <Money key="tt" minor={invoice.totalMinor} />, formatIstDate(invoice.issuedAt)],
          }))}
        />
      )}
    </QueryState>
  );
}

function Tax() {
  const { api, orgSlug } = useSellerOrg();
  const rows = useApiQuery<Paginated<TaxWithholdingDto>>(`tax-withholdings:${orgSlug}`, (signal) => api.finance.taxWithholdings({ limit: 50 }, { signal }));
  return (
    <QueryState query={rows} loadingLabel="Loading tax records">
      {(page) => (
        <DataTable
          caption="TCS and TDS"
          columns={['Period', 'Kind', 'On', 'Rate', 'Amount', 'Filing reference']}
          empty="No TCS or TDS deducted yet."
          rows={page.items.map((row) => ({
            key: row.id,
            cells: [row.period, row.kind, <Money key="b" minor={row.baseMinor} />, formatBpsPercent(row.rateBps), <Money key="a" minor={row.amountMinor} />, row.filedRef ?? 'Not filed yet'],
          }))}
        />
      )}
    </QueryState>
  );
}

/** Finance (Plan 02 §8): payouts, per-batch statements, platform invoices and tax deductions. */
export default function FinancePage() {
  const { can } = useSellerOrg();
  const [tab, setTab] = useState<TabId>('payouts');
  if (!can('finance:read')) {
    return (
      <WorkspaceShell pageTitle="Payouts">
        <StatePanel kind="permission" title="No access to payouts" description="Ask an owner or admin for finance access." />
      </WorkspaceShell>
    );
  }
  return (
    <WorkspaceShell pageTitle="Payouts">
      <Section title="Payouts and statements" description="Buyer payments are held by our RBI-regulated payment partner and released to you in the stages set in each batch's terms.">
        <Tabs
          ariaLabel="Finance sections"
          value={tab}
          onChange={setTab}
          items={[
            { id: 'payouts', label: 'Payouts' },
            { id: 'statements', label: 'Batch statements' },
            { id: 'invoices', label: 'Invoices' },
            { id: 'tax', label: 'TCS and TDS' },
          ]}
        />
        {tab === 'payouts' ? <Payouts /> : null}
        {tab === 'statements' ? <Statements /> : null}
        {tab === 'invoices' ? <Invoices /> : null}
        {tab === 'tax' ? <Tax /> : null}
      </Section>
    </WorkspaceShell>
  );
}

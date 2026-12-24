'use client';

import type { BatchDetailDto, BatchProgressDto } from '@hunchlabs/contracts';
import { FundingProgress, Money, humaniseEnum } from '@hunchlabs/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { updatedAgoLabel } from '@/lib/public-data/progress';
import { DataTable, QueryState, Section } from '../../ui';

const CHANNEL_LABELS: Record<string, string> = { WHATSAPP: 'WhatsApp', INSTAGRAM: 'Instagram', YOUTUBE: 'YouTube', EMAIL: 'Email' };

/** Seller progress (Plan 02 §11.3): exact numbers, plus whether the public page shows them yet. */
export function ProgressPanel({ batch }: { batch: BatchDetailDto }) {
  const { api, orgSlug } = useSellerOrg();
  const progress = useApiQuery<BatchProgressDto>(`batch-progress:${orgSlug}:${batch.id}`, (signal) => api.batches.progress(batch.id, { signal }));
  const tierLabel = (tierId: string, code: string) => batch.terms?.tiers.find((tier) => tier.id === tierId)?.label ?? code;
  const zoneLabel = (code: string) => batch.terms?.zones.find((zone) => zone.code === code)?.label ?? code;

  return (
    <Section title="Progress" actions={progress.data ? <span className="font-label text-label-sm text-muted">{updatedAgoLabel(progress.data.updatedAt)}</span> : null}>
      <QueryState query={progress} loadingLabel="Loading progress">
        {(data) => (
          <div className="flex flex-col gap-gutter-lg">
            <FundingProgress
              audience="seller"
              publiclyVisible={Boolean(batch.progressPublicAt)}
              targetCapitalMinor={data.targetCapitalMinor}
              progress={{
                pctBps: data.pctBps,
                committedCapitalMinor: data.counters.committedCapitalMinor,
                buyerCount: data.counters.confirmedPreorderCount,
                remainingUnits: data.remainingUnits,
                soldOut: data.remainingUnits === 0,
              }}
            />
            {data.heldPreorderCount > 0 ? (
              <p className="font-body text-body-md text-muted">{data.heldPreorderCount} pre-order(s) are on a risk check and are not counted yet.</p>
            ) : null}
            {batch.paymentMode === 'RESERVE_THEN_PAY' && data.counters.reservedCapitalMinor > 0 ? (
              <p className="font-body text-body-md text-muted">
                Reserved, not paid: <Money minor={data.counters.reservedCapitalMinor} paise="never" />
              </p>
            ) : null}
            <div className="grid grid-cols-1 gap-gutter-lg lg:grid-cols-3">
              <DataTable
                caption="By tier"
                columns={['Tier', 'Items', 'Units', 'Value']}
                empty="No pre-orders yet."
                rows={data.byTier.map((row) => ({ key: row.tierId, cells: [tierLabel(row.tierId, row.code), row.items, row.units, <Money key="m" minor={row.capitalMinor} paise="never" />] }))}
              />
              <DataTable
                caption="By delivery zone"
                columns={['Zone', 'Pre-orders', 'Units']}
                empty="No pre-orders yet."
                rows={data.byZone.map((row) => ({ key: row.zoneCode, cells: [zoneLabel(row.zoneCode), row.preorders, row.units] }))}
              />
              <DataTable
                caption="By channel"
                columns={['Channel', 'Pre-orders', 'Value']}
                empty="No pre-orders yet."
                rows={data.byChannel.map((row, index) => ({
                  key: row.channel ?? `direct-${index}`,
                  cells: [row.channel ? (CHANNEL_LABELS[row.channel] ?? humaniseEnum(row.channel)) : 'Direct', row.preorders, <Money key="m" minor={row.capitalMinor} paise="never" />],
                }))}
              />
            </div>
          </div>
        )}
      </QueryState>
    </Section>
  );
}

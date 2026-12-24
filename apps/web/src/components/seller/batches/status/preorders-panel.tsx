'use client';

import { useState } from 'react';
import { preorderStatusSchema, type PreorderStatus, type SellerPreorderDto } from '@hunchlabs/contracts';
import type { Paginated } from '@hunchlabs/api-client';
import { Button, Money, Select, StatusBadge } from '@hunchlabs/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { isNotAvailableYet } from '@/lib/api/errors';
import { formatIstDateTime } from '@/lib/public-data/format';
import { stateName } from '@/lib/public-data/india';
import { DataTable, QueryState, Section } from '../../ui';

/** Masked buyer list (Plan 02 §11.3): initials, city and PIN prefix until the batch is locked. */
export function PreordersPanel({ batchId }: { batchId: string }) {
  const { api, orgSlug, can } = useSellerOrg();
  const [status, setStatus] = useState<PreorderStatus | ''>('');
  const [cursor, setCursor] = useState<string | null>(null);
  const preorders = useApiQuery<Paginated<SellerPreorderDto>>(can('preorder:read') ? `batch-preorders:${orgSlug}:${batchId}:${status}:${cursor ?? ''}` : null, (signal) =>
    api.batches.preorders(batchId, { limit: 50, ...(status ? { status } : {}), ...(cursor ? { cursor } : {}) }, { signal }),
  );

  if (!can('preorder:read')) return null;

  return (
    <Section
      title="Pre-orders"
      description="Buyer names and addresses stay masked until the goal is met and the batch is locked for production."
      actions={
        isNotAvailableYet(preorders.error) ? null : (
          <Select id="po-status" label="Status" value={status} onChange={(e) => { setStatus(e.target.value as PreorderStatus | ''); setCursor(null); }} className="min-w-[180px]">
            <option value="">All</option>
            {preorderStatusSchema.options.map((option) => (
              <option key={option} value={option}>
                {option.replace(/_/g, ' ').toLowerCase()}
              </option>
            ))}
          </Select>
        )
      }
    >
      <QueryState query={preorders} loadingLabel="Loading pre-orders" unavailable="The buyer list isn't available yet.">
        {(page) => (
          <div className="flex flex-col gap-gutter-md">
            <DataTable
              caption="Pre-orders"
              columns={['Number', 'Status', 'Items', 'Total', 'Ship to', 'Placed']}
              empty="No pre-orders yet."
              rows={page.items.map((preorder) => ({
                key: preorder.id,
                cells: [
                  preorder.number,
                  <StatusBadge key="s" kind="preorder" status={preorder.status} />,
                  preorder.items.map((item) => `${item.quantity} × ${item.tierLabel}`).join(', '),
                  <Money key="t" minor={preorder.totalMinor} />,
                  preorder.shippingAddress
                    ? `${preorder.shippingAddress.name}, ${preorder.shippingAddress.city} ${preorder.shippingAddress.pincode}`
                    : `${preorder.maskedAddress.nameInitial}., ${preorder.maskedAddress.city}, ${stateName(preorder.maskedAddress.stateCode)} ${preorder.maskedAddress.pincodePrefix}xxx`,
                  formatIstDateTime(preorder.createdAt),
                ],
              }))}
            />
            <div className="flex gap-gutter-sm">
              {cursor ? (
                <Button size="sm" variant="ghost" onClick={() => setCursor(null)}>
                  First page
                </Button>
              ) : null}
              {page.page.hasMore && page.page.nextCursor ? (
                <Button size="sm" variant="secondary" onClick={() => setCursor(page.page.nextCursor)}>
                  Next page
                </Button>
              ) : null}
            </div>
          </div>
        )}
      </QueryState>
    </Section>
  );
}

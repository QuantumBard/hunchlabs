'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { BuyerPreorderSummaryDto } from '@hunchlabs/contracts';
import type { Paginated } from '@hunchlabs/api-client';
import { Button, Card, Money, StatePanel, StatusBadge } from '@hunchlabs/ui';
import { BuyerShell } from '@/components/buyer-shell';
import { QueryState } from '@/components/seller/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { signInHref, useMe } from '@/hooks/use-me';
import { getBrowserApi } from '@/lib/api/browser';
import { formatIstDate } from '@/lib/public-data/format';

export default function OrdersPage() {
  const { me, loading } = useMe();
  const [cursor, setCursor] = useState<string | null>(null);
  const orders = useApiQuery<Paginated<BuyerPreorderSummaryDto>>(me ? `my-preorders:${me.auth.userId}:${cursor ?? ''}` : null, (signal) =>
    getBrowserApi().buyer.preorders({ limit: 20, ...(cursor ? { cursor } : {}) }, { signal }),
  );

  return (
    <BuyerShell title="My pre-orders">
      {loading ? (
        <StatePanel kind="loading" title="Loading" description="" />
      ) : !me ? (
        <StatePanel kind="permission" title="Sign in to see your pre-orders" description="Use the mobile number you pre-ordered with." actionLabel="Sign in" actionHref={signInHref('/orders')} />
      ) : (
        <QueryState
          query={orders}
          loadingLabel="Loading your pre-orders"
          empty={(page) =>
            page.items.length === 0 && !cursor ? (
              <StatePanel kind="empty" title="No pre-orders yet" description="When you pre-order a batch, you can follow it here: progress, dispatch and refunds." actionLabel="How pre-orders work" actionHref="/how-it-works" />
            ) : null
          }
        >
          {(page) => (
            <div className="flex flex-col gap-gutter-md">
              <ul className="flex flex-col gap-gutter-sm">
                {page.items.map((order) => (
                  <li key={order.id}>
                    <Link href={`/orders/${order.id}`}>
                      <Card variant="interactive" className="flex items-center gap-gutter-md">
                        {order.primaryImageUrl ? (
                          // Public product image (CDN).
                          <img src={order.primaryImageUrl} alt="" className="h-16 w-16 shrink-0 rounded-sm object-cover" />
                        ) : null}
                        <div className="flex min-w-0 flex-1 flex-col gap-gutter-xs">
                          <span className="truncate font-title text-title-md text-cloud">{order.productTitle}</span>
                          <span className="font-label text-label-sm text-muted">
                            {order.sellerDisplayName} · {order.number} · {formatIstDate(order.createdAt)}
                          </span>
                        </div>
                        <div className="flex flex-col items-end gap-gutter-xs">
                          <Money minor={order.totalMinor} className="font-label text-label-lg text-cloud" />
                          <StatusBadge kind="preorder" status={order.status} />
                        </div>
                      </Card>
                    </Link>
                  </li>
                ))}
              </ul>
              {page.page.hasMore && page.page.nextCursor ? (
                <div>
                  <Button size="sm" variant="secondary" onClick={() => setCursor(page.page.nextCursor)}>
                    Older pre-orders
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </QueryState>
      )}
    </BuyerShell>
  );
}

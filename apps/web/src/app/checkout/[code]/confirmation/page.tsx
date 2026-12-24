'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, use } from 'react';
import type { BuyerPreorderDto } from '@hunchlabs/contracts';
import { Card, Money, StatePanel, StatusBadge } from '@hunchlabs/ui';
import { classifyPreorderStatus } from '@/components/buyer/checkout/machine';
import { Facts, QueryState } from '@/components/seller/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { signInHref, useMe } from '@/hooks/use-me';
import { getBrowserApi } from '@/lib/api/browser';
import { formatCutoff, formatIstDate } from '@/lib/public-data/format';

function Confirmation({ order, code }: { order: BuyerPreorderDto; code: string }) {
  const outcome = classifyPreorderStatus(order.status, true);
  const title = outcome === 'confirmed' ? 'You’re in this batch' : outcome === 'failed' ? 'This pre-order isn’t active' : 'Payment not confirmed yet';
  return (
    <div className="flex flex-col gap-gutter-lg">
      <div className="flex flex-col gap-gutter-xs">
        <h1 className="font-headline text-headline-sm text-cloud">{title}</h1>
        <p className="font-body text-body-md text-muted">
          {order.batch.productTitle} by {order.batch.sellerDisplayName} · {order.number}
        </p>
        <div>
          <StatusBadge kind="preorder" status={order.status} />
        </div>
      </div>
      <Card className="flex flex-col gap-gutter-md">
        <Facts
          items={[
            { label: 'Paid', value: <Money minor={order.paidMinor} /> },
            { label: 'Batch closes', value: formatCutoff(order.batch.cutoffAt) },
            { label: 'Dispatch by', value: formatIstDate(order.batch.estDispatchBy) },
            { label: 'Terms', value: order.termsLabel },
          ]}
        />
        <p className="font-body text-body-md text-muted">
          Your payment is held by our RBI-regulated payment partner. If the batch doesn&apos;t reach its goal, you get a full refund to your original payment method. We&apos;ll message you when the
          batch reaches its goal, and again when it ships.
        </p>
      </Card>
      <div className="flex flex-wrap gap-gutter-md">
        <Link href={`/orders/${order.id}`} className="font-label text-label-lg text-accent-red hover:underline">
          View your pre-order
        </Link>
        <Link href={`/b/${code}`} className="font-label text-label-lg text-muted hover:text-cloud">
          Back to the batch page
        </Link>
      </div>
    </div>
  );
}

function ConfirmationLoader({ code }: { code: string }) {
  const search = useSearchParams();
  const preorderId = search.get('preorder') ?? '';
  const { me, loading } = useMe();
  const order = useApiQuery<BuyerPreorderDto>(me && preorderId ? `confirmation:${preorderId}` : null, (signal) => getBrowserApi().buyer.preorder(preorderId, { signal }));
  if (!preorderId) return <StatePanel kind="empty" title="No pre-order to show" description="Open your pre-orders to see everything you have ordered." actionLabel="My pre-orders" actionHref="/orders" />;
  if (loading) return <StatePanel kind="loading" title="Loading" description="" />;
  if (!me) {
    return <StatePanel kind="permission" title="Sign in to see your receipt" description="Use the mobile number you pre-ordered with." actionLabel="Sign in" actionHref={signInHref(`/checkout/${code}/confirmation?preorder=${preorderId}`)} />;
  }
  return <QueryState query={order} loadingLabel="Loading your pre-order">{(data) => <Confirmation order={data} code={code} />}</QueryState>;
}

/** Confirmation after the provider webhook confirms payment (refresh-safe: reads the pre-order). */
export default function CheckoutConfirmationPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  return (
    <Suspense fallback={<StatePanel kind="loading" title="Loading" description="" />}>
      <ConfirmationLoader code={code} />
    </Suspense>
  );
}

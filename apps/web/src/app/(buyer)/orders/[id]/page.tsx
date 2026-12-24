'use client';

import Link from 'next/link';
import { use, useState } from 'react';
import type { BuyerPreorderDto } from '@hunchlabs/contracts';
import { Card, Money, StatePanel, StatusBadge } from '@hunchlabs/ui';
import { BuyerShell } from '@/components/buyer-shell';
import { AmendmentPanel, CancelPanel, DeliveryPanel, DocumentsPanel, RefundsPanel, Timeline } from '@/components/buyer/order/order-panels';
import { GrievanceForm } from '@/components/buyer/order/grievance-form';
import { Facts, QueryState } from '@/components/seller/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { signInHref, useMe } from '@/hooks/use-me';
import { getBrowserApi } from '@/lib/api/browser';
import { formatIstDate } from '@/lib/public-data/format';
import { stateName } from '@/lib/public-data/india';

function Block({ title, children, id }: { title: string; children: React.ReactNode; id?: string }) {
  return (
    <Card className="flex flex-col gap-gutter-md" id={id}>
      <h2 className="font-title text-title-md text-cloud">{title}</h2>
      {children}
    </Card>
  );
}

function OrderDetail({ order, onChanged }: { order: BuyerPreorderDto; onChanged: (next: BuyerPreorderDto) => void }) {
  const [showGrievance, setShowGrievance] = useState(false);
  const address = order.shippingAddress;
  return (
    <div className="flex flex-col gap-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-title text-title-lg text-cloud">{order.batch.productTitle}</h1>
          <span className="font-label text-label-sm text-muted">
            by {order.batch.sellerDisplayName} · {order.number}
          </span>
        </div>
        <StatusBadge kind="preorder" status={order.status} />
      </div>

      {order.status === 'PENDING_PAYMENT' ? (
        <Card className="flex flex-col gap-gutter-xs">
          <h2 className="font-title text-title-md text-cloud">Payment not completed</h2>
          <p className="font-body text-body-md text-muted">
            Your units are held briefly while you pay. If the payment didn&apos;t go through, the hold lapses and nothing is charged; you can pre-order again from the{' '}
            <Link href={`/b/${order.batch.publicCode}`} className="text-accent-red hover:underline">
              batch page
            </Link>
            .
          </p>
        </Card>
      ) : null}

      <AmendmentPanel order={order} onChanged={onChanged} />

      <Block title="What happens next">
        <Timeline order={order} />
        <Facts
          items={[
            { label: 'Batch closes', value: formatIstDate(order.batch.cutoffAt) },
            { label: 'Dispatch by', value: formatIstDate(order.batch.estDispatchBy) },
            { label: 'Terms', value: order.termsLabel },
          ]}
        />
        <p className="font-body text-body-md text-muted">
          Your payment is held by our RBI-regulated payment partner. If the batch doesn&apos;t reach its goal, you get a full refund.{' '}
          <Link href={`/b/${order.batch.publicCode}`} className="text-accent-red hover:underline">
            View the batch
          </Link>
        </p>
        <CancelPanel order={order} onChanged={onChanged} />
      </Block>

      <Block title="Payment">
        <Facts
          items={[
            ...order.items.map((item) => ({ label: `${item.quantity} × ${item.tierLabel}`, value: <Money minor={item.lineTotalMinor} /> })),
            { label: 'Delivery', value: <Money minor={order.deliveryFeeMinor} zeroAsFree /> },
            { label: 'Total', value: <Money minor={order.totalMinor} /> },
            { label: 'Paid', value: <Money minor={order.paidMinor} /> },
            ...(order.refundedMinor > 0 ? [{ label: 'Refunded', value: <Money minor={order.refundedMinor} /> }] : []),
          ]}
        />
        <RefundsPanel order={order} />
      </Block>

      {order.shipment ? (
        <Block title="Delivery">
          <DeliveryPanel order={order} onChanged={onChanged} onProblem={() => setShowGrievance(true)} />
        </Block>
      ) : null}

      {address ? (
        <Block title="Shipping to">
          <address className="whitespace-pre-line font-body text-body-md not-italic text-cloud">
            {[address.name, address.line1, address.line2, address.landmark, `${address.city}, ${stateName(address.stateCode)} ${address.pincode}`].filter(Boolean).join('\n')}
          </address>
        </Block>
      ) : null}

      <Block title="Receipts and invoices">
        <DocumentsPanel orderId={order.id} />
      </Block>

      <Block title="Need help?" id="help">
        {showGrievance ? (
          <GrievanceForm preorderId={order.id} batchId={order.batchId} />
        ) : (
          <div className="flex flex-col gap-gutter-sm">
            <p className="font-body text-body-md text-muted">Tell us about a problem with this pre-order. You get a ticket number at once, and a reply within 48 hours.</p>
            <div>
              <button type="button" onClick={() => setShowGrievance(true)} className="font-label text-label-lg text-accent-red hover:underline">
                Report a problem
              </button>
            </div>
          </div>
        )}
      </Block>
    </div>
  );
}

export default function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { me, loading } = useMe();
  const order = useApiQuery<BuyerPreorderDto>(me ? `my-preorder:${id}` : null, (signal) => getBrowserApi().buyer.preorder(id, { signal }));
  return (
    <BuyerShell>
      <Link href="/orders" className="font-label text-label-sm text-muted hover:text-cloud">
        ← My pre-orders
      </Link>
      {loading ? (
        <StatePanel kind="loading" title="Loading" description="" />
      ) : !me ? (
        <StatePanel kind="permission" title="Sign in to see this pre-order" description="Use the mobile number you pre-ordered with." actionLabel="Sign in" actionHref={signInHref(`/orders/${id}`)} />
      ) : (
        <QueryState query={order} loadingLabel="Loading your pre-order">
          {(data) => <OrderDetail order={data} onChanged={order.setData} />}
        </QueryState>
      )}
    </BuyerShell>
  );
}

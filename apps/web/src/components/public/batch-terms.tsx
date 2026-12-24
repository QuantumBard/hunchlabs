import type { BatchPaymentMode, PublicBatchDto } from '@hunchlabs/contracts';
import { dispatchSentence, holdSentence, refundSentence, returnPolicySummary } from '@/lib/public-data/claims';
import { preorderDeadline } from '@/lib/public-data/batch-state';

/**
 * "How this batch works", rendered from this batch's own terms (Plan 03 §3.3 #2–4): who holds the
 * money and when the maker is paid, the refund promise, when it ships, and returns.
 */
export function BatchTerms({
  batch,
  paymentMode = 'HELD_UPFRONT',
}: {
  batch: Pick<PublicBatchDto, 'releasePolicy' | 'closeAt' | 'cutoffAt' | 'estDispatchFrom' | 'estDispatchBy' | 'dispatchDeadlineAt' | 'returnPolicyCode' | 'termsLabel' | 'termsChecksumSha256' | 'seller'>;
  /** The public DTO doesn't carry the payment mode yet; batches default to held payments. */
  paymentMode?: BatchPaymentMode;
}) {
  const items = [
    { title: 'Your money', body: holdSentence(batch.releasePolicy, paymentMode, batch.seller.displayName) },
    { title: 'If the goal isn’t met', body: refundSentence(preorderDeadline(batch)) },
    { title: 'When it ships', body: dispatchSentence(batch) },
    { title: 'Returns', body: returnPolicySummary(batch.returnPolicyCode) },
  ];
  return (
    <section aria-labelledby="batch-terms" id="terms" className="flex flex-col gap-gutter-md">
      <h2 id="batch-terms" className="font-title text-title-md text-cloud">
        How this batch works
      </h2>
      <dl className="flex flex-col gap-gutter-md">
        {items.map((item) => (
          <div key={item.title} className="flex flex-col gap-gutter-xs">
            <dt className="font-label text-label-lg text-cloud">{item.title}</dt>
            <dd className="font-body text-body-md text-muted">{item.body}</dd>
          </div>
        ))}
      </dl>
      <p className="font-label text-label-sm text-muted">
        Terms: {batch.termsLabel} · reference {batch.termsChecksumSha256.slice(0, 12)}. You can cancel for a full refund until the batch closes.
      </p>
    </section>
  );
}

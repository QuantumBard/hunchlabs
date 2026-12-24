/**
 * Fallback payment paths (Plan 02 §6.2a steps 2–3). Interfaces only: no adapter is built until
 * the provider confirms the mechanics in writing. The engine talks to {@link PaymentProviderPort};
 * an adapter for either path implements that port by composing one of these.
 */

/** PayU split settlements with `release_settlement` (fallback 1). */
export interface PayuSplitSettlementPort {
  readonly name: 'payu';
  /** Create a payment with split details to the seller's PayU child merchant, held until release. */
  createSplitPayment(input: {
    amountMinor: bigint;
    txnId: string;
    childMerchantId: string;
    splitAmountMinor: bigint;
  }): Promise<{ payuPaymentId: string }>;
  /** Release a held split (PayU `release_settlement`); partial release is UNVERIFIED (§6.4). */
  releaseSettlement(input: { payuPaymentId: string; amountMinor: bigint }): Promise<{ released: boolean }>;
  refund(input: { payuPaymentId: string; amountMinor: bigint; idempotencyKey: string }): Promise<{ refundId: string }>;
}

/** Trustee escrow (Razorpay Escrow+, Cashfree OneEscrow, CastlerX): disbursement instructions (fallback 2). */
export interface TrusteeEscrowPort {
  readonly name: 'escrow';
  /** Escrow account balance attributable to one batch (I-2 reconciliation). */
  batchBalance(batchRef: string): Promise<bigint>;
  /** Instruct the trustee to pay a beneficiary allowed by the escrow agreement (seller or supplier). */
  disburse(input: {
    batchRef: string;
    beneficiaryRef: string;
    amountMinor: bigint;
    purpose: 'TRANCHE_A' | 'TRANCHE_B' | 'TRANCHE_C' | 'FEE';
    idempotencyKey: string;
  }): Promise<{ instructionId: string; status: 'PENDING' | 'EXECUTED' | 'REJECTED' }>;
  /** Refund a payer through the collecting PA ("original method of payment", §6.1). */
  refundPayer(input: { paymentRef: string; amountMinor: bigint; idempotencyKey: string }): Promise<{ refundId: string }>;
}

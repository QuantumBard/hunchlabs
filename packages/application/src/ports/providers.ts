/**
 * Provider ports (Plan 02 §6, §3.2, §7). Every port has a `mock` implementation selected by env
 * (`PAYMENT_PROVIDER`, `KYC_PROVIDER`, `LOGISTICS_PROVIDER`, `SMS_PROVIDER`); real adapters are
 * added behind the same interfaces. Amounts are integer paise (bigint).
 */

export type StorageVisibility = 'PUBLIC' | 'PRIVATE';

export interface StorageSignedUploadInput {
  organisationId: string | null;
  purpose: string;
  visibility: StorageVisibility;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
}

export interface StoragePort {
  createSignedUploadUrl(input: StorageSignedUploadInput): Promise<{
    bucket: string;
    storageKey: string;
    uploadUrl: string;
    expiresAt: Date;
  }>;
  createSignedDownloadUrl(storageKey: string, ttlSeconds: number): Promise<string>;
}

export interface CreateProviderOrderInput {
  amountMinor: bigint;
  currency: string;
  receipt: string;
  idempotencyKey: string;
  notes?: Record<string, string>;
}

export interface PaymentProviderPort {
  readonly provider: string;
  createOrder(input: CreateProviderOrderInput): Promise<{ providerOrderId: string; expiresAt: Date | null }>;
  refund(input: { providerPaymentId: string; amountMinor: bigint; idempotencyKey: string }): Promise<{ providerRefundId: string }>;
  verifyWebhookSignature(rawBody: Uint8Array, signature: string | undefined): boolean;
}

export type KycCheckKind = 'PAN' | 'GSTIN' | 'CIN_LLPIN' | 'UDYAM' | 'BANK_ACCOUNT' | 'FSSAI' | 'DIGILOCKER' | 'NAME_MATCH';

export interface KycProviderPort {
  readonly provider: string;
  verify(input: { kind: KycCheckKind; payload: Record<string, string> }): Promise<{
    status: 'PASSED' | 'FAILED' | 'MISMATCH' | 'ERROR' | 'PENDING';
    providerRef: string | null;
    nameMatchScore: number | null;
    /** Redacted summary safe to persist (no raw PAN/account numbers). */
    summary: Record<string, unknown>;
  }>;
}

export interface SmsSenderPort {
  sendOtp(input: { phoneE164: string; otp: string; idempotencyKey: string }): Promise<{ providerMessageId: string }>;
}

export interface EmailSenderPort {
  send(input: { to: string; template: string; variables: Record<string, string>; idempotencyKey: string }): Promise<void>;
}

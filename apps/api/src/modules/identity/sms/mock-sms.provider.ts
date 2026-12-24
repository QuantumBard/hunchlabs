import { randomUUID } from 'node:crypto';

import { Logger } from '@nestjs/common';

import { maskPhone, type SmsProviderPort } from './sms-provider.port';

export interface RecordedSms {
  phoneE164: string;
  otp: string;
  sentAt: Date;
  providerMessageId: string;
}

const MAX_RECORDS = 500;
const RECORD_TTL_MS = 15 * 60_000;

/**
 * Local/e2e SMS provider. In non-hosted environments it logs the code and keeps the latest one per
 * phone in memory so tests (and `GET /v1/internal/dev/sms`) can read it. In hosted environments it
 * neither logs nor stores codes: it only acknowledges, so a misconfigured staging cannot leak OTPs.
 */
export class MockSmsProvider implements SmsProviderPort {
  readonly name = 'mock' as const;
  private readonly logger = new Logger('MockSmsProvider');
  private readonly records = new Map<string, RecordedSms>();

  constructor(private readonly options: { recordCodes: boolean; now?: () => Date }) {
    if (!options.recordCodes) {
      this.logger.warn('SMS_PROVIDER=mock in a hosted environment: codes are not delivered, logged or stored');
    }
  }

  async sendOtp(input: { phoneE164: string; otp: string; idempotencyKey: string }): Promise<{ providerMessageId: string }> {
    const providerMessageId = `mock_${randomUUID()}`;
    if (!this.options.recordCodes) return { providerMessageId };

    const sentAt = this.options.now?.() ?? new Date();
    this.records.delete(input.phoneE164);
    this.records.set(input.phoneE164, { phoneE164: input.phoneE164, otp: input.otp, sentAt, providerMessageId });
    while (this.records.size > MAX_RECORDS) {
      const oldest = this.records.keys().next().value;
      if (oldest === undefined) break;
      this.records.delete(oldest);
    }
    this.logger.log(`[mock-sms] code for ${maskPhone(input.phoneE164)}: ${input.otp} (local only)`);
    return { providerMessageId };
  }

  /** Latest code sent to the number in the last 15 minutes (local/e2e only). */
  latestFor(phoneE164: string): RecordedSms | null {
    if (!this.options.recordCodes) return null;
    const record = this.records.get(phoneE164);
    const now = this.options.now?.() ?? new Date();
    if (!record || now.getTime() - record.sentAt.getTime() > RECORD_TTL_MS) return null;
    return record;
  }

  get recordsCodes(): boolean {
    return this.options.recordCodes;
  }
}

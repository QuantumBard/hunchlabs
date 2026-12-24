import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ApiEnv } from '@hunchlabs/config';
import { z } from 'zod';

import { API_ENV } from '../../../config/api-config.module';
import { PiiHasher } from '../../../infrastructure/platform/pii-hasher.service';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { SMS_PROVIDER, SmsProviderError, type SmsProviderPort, maskPhone } from './sms-provider.port';
import { SMS_SEND_LOG, type SmsBlockReason, type SmsSendLog, type SmsSendPolicy } from './sms-send-log';
import { parseWebhookSecrets, verifyStandardWebhook, WebhookVerificationError } from './standard-webhooks';

/** Supabase Send SMS hook payload (Plan 01 §3.1): `user` + `sms.otp`; extra fields are ignored. */
const sendSmsHookPayloadSchema = z
  .object({
    user: z
      .object({
        id: z.string().uuid(),
        phone: z.string().nullish(),
        phone_change: z.string().nullish(),
      })
      .passthrough(),
    sms: z
      .object({
        otp: z.string().regex(/^\d{4,10}$/),
        phone: z.string().nullish(),
        sms_type: z.string().nullish(),
      })
      .passthrough(),
  })
  .passthrough();

/** Indian mobiles only (Plan 01 §3.5): `^\+91[6-9]\d{9}$`. Supabase sends digits without the plus. */
export function normaliseHookPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/[\s\-()]/g, '');
  const e164 = digits.startsWith('+') ? digits : `+${digits}`;
  return /^\+91[6-9]\d{9}$/.test(e164) ? e164 : null;
}

/** The number the code goes to: explicit `sms.phone`, the pending `phone_change` for change flows, else `user.phone`. */
export function hookTargetPhone(payload: z.infer<typeof sendSmsHookPayloadSchema>): string | null | undefined {
  if (payload.sms.phone) return payload.sms.phone;
  if (payload.sms.sms_type === 'phone_change' && payload.user.phone_change) return payload.user.phone_change;
  return payload.user.phone ?? payload.user.phone_change;
}

/**
 * What the controller writes back. Supabase reads user-facing errors from a 200 body
 * `{ error: { http_code, message } }`; 401 means "bad signature"; 503 + `retry-after` asks it to retry.
 */
export interface HookReply {
  status: 200 | 400 | 401 | 503;
  body: Record<string, unknown>;
  retryAfterSec?: number;
}

const BLOCK_MESSAGES: Record<SmsBlockReason, string> = {
  PHONE_HOURLY_CAP: 'Too many codes were sent to this number. Wait a while, or continue with email instead.',
  PHONE_DAILY_CAP: 'Too many codes were sent to this number today. Try again tomorrow, or continue with email instead.',
  DAILY_BUDGET: 'We cannot send SMS codes to new numbers right now. Please continue with email instead.',
};

export function resolveSmsSendPolicy(env: Pick<ApiEnv, 'SMS_OTP_PER_PHONE_HOURLY_CAP' | 'SMS_OTP_PER_PHONE_DAILY_CAP' | 'SMS_OTP_DAILY_BUDGET'>): SmsSendPolicy {
  return {
    perPhoneHourly: env.SMS_OTP_PER_PHONE_HOURLY_CAP,
    perPhoneDaily: env.SMS_OTP_PER_PHONE_DAILY_CAP,
    dailyBudget: env.SMS_OTP_DAILY_BUDGET,
  };
}

/**
 * Send SMS hook (Plan 01 T10, §3.1): verify the Standard Webhooks signature, accept +91 mobiles only,
 * enforce the per-phone caps and the daily breaker, dedupe on `webhook-id`, send via the provider.
 * Phone numbers never reach logs unmasked; codes are logged only by the local mock provider.
 */
@Injectable()
export class SmsHookService {
  private readonly logger = new Logger('SmsHook');
  private readonly secrets: Buffer[];
  private readonly policy: SmsSendPolicy;

  constructor(
    @Inject(API_ENV) env: ApiEnv,
    @Inject(SMS_PROVIDER) private readonly provider: SmsProviderPort,
    @Inject(SMS_SEND_LOG) private readonly log: SmsSendLog,
    private readonly hasher: PiiHasher,
    private readonly prisma: PrismaService,
  ) {
    this.policy = resolveSmsSendPolicy(env);
    try {
      this.secrets = parseWebhookSecrets(env.SEND_SMS_HOOK_SECRET);
    } catch (error) {
      this.logger.error(`SEND_SMS_HOOK_SECRET is invalid: ${(error as Error).message}`);
      this.secrets = [];
    }
    if (this.secrets.length === 0) this.logger.warn('SEND_SMS_HOOK_SECRET is not set: the Send SMS hook rejects every call');
  }

  async handle(
    headers: { id: string | undefined; timestamp: string | undefined; signature: string | undefined },
    rawBody: Buffer | undefined,
    now: Date = new Date(),
  ): Promise<HookReply> {
    if (!rawBody) return { status: 400, body: hookError(400, 'Missing request body') };
    if (this.secrets.length === 0) {
      return { status: 503, body: hookError(503, 'SMS sign-in is not configured. Please continue with email.') };
    }

    let webhookId: string;
    try {
      webhookId = verifyStandardWebhook(this.secrets, headers, rawBody, Math.floor(now.getTime() / 1000)).id;
    } catch (error) {
      if (error instanceof WebhookVerificationError) {
        this.logger.warn(`Send SMS hook rejected: ${error.reason}`);
        return { status: 401, body: hookError(401, 'Invalid webhook signature') };
      }
      throw error;
    }

    let payload: z.infer<typeof sendSmsHookPayloadSchema>;
    try {
      payload = sendSmsHookPayloadSchema.parse(JSON.parse(rawBody.toString('utf8')));
    } catch {
      return { status: 400, body: hookError(400, 'Invalid hook payload') };
    }

    const phone = normaliseHookPhone(hookTargetPhone(payload));
    if (!phone) {
      return { status: 200, body: hookError(400, 'Only Indian mobile numbers (+91) can receive sign-in codes.') };
    }

    const phoneHash = this.hasher.hash(phone);
    const decision = await this.log.reserve({
      webhookId,
      userId: payload.user.id,
      phoneHash,
      now,
      policy: this.policy,
      isKnownNumber: async () =>
        (await this.prisma.user.count({ where: { phoneE164: phone, phoneVerifiedAt: { not: null }, status: 'ACTIVE' } })) > 0,
    });

    switch (decision.kind) {
      case 'duplicate_sent':
        return { status: 200, body: {} };
      case 'in_flight':
        return { status: 503, body: hookError(503, 'A code is already being sent.'), retryAfterSec: 2 };
      case 'blocked':
        if (decision.reason === 'DAILY_BUDGET') {
          this.logger.error(`SMS_BUDGET_BREAKER_OPEN: daily SMS budget (${this.policy.dailyBudget}) reached; new numbers are refused`);
        } else {
          this.logger.warn(`SMS cap ${decision.reason} for ${maskPhone(phone)}`);
        }
        return { status: 200, body: hookError(429, BLOCK_MESSAGES[decision.reason], decision.retryAfterSec) };
      case 'proceed':
        break;
    }

    try {
      const sent = await this.provider.sendOtp({ phoneE164: phone, otp: payload.sms.otp, idempotencyKey: webhookId });
      await this.log.markSent({ webhookId, userId: payload.user.id, provider: this.provider.name, providerMessageId: sent.providerMessageId });
      return { status: 200, body: {} };
    } catch (error) {
      await this.log.release({ webhookId, userId: payload.user.id }).catch(() => undefined);
      if (error instanceof SmsProviderError && error.retryable) {
        this.logger.warn(`SMS provider ${this.provider.name} unavailable (${error.message}); asking Supabase to retry`);
        return { status: 503, body: hookError(503, 'SMS delivery is temporarily unavailable.'), retryAfterSec: 2 };
      }
      this.logger.error(`SMS provider ${this.provider.name} failed for ${maskPhone(phone)}: ${(error as Error).message}`);
      return { status: 200, body: hookError(500, 'We could not send the SMS. Try again, or continue with email instead.') };
    }
  }
}

function hookError(httpCode: number, message: string, retryAfterSec?: number): Record<string, unknown> {
  return { error: { http_code: httpCode, message, ...(retryAfterSec ? { retry_after_sec: retryAfterSec } : {}) } };
}

import { Controller, Get, Inject, type RawBodyRequest, Post, Query, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { type ApiEnv, isHostedEnvironment } from '@hunchlabs/config';
import { normaliseIndianMobile } from '@hunchlabs/contracts';
import type { Response } from 'express';

import { notFound } from '../../../common/errors/api.exception';
import type { ApiRequest } from '../../../common/request';
import { envelope } from '../../../common/response';
import { API_ENV } from '../../../config/api-config.module';
import { Public } from '../decorators';
import { MockSmsProvider } from './mock-sms.provider';
import { SMS_PROVIDER, type SmsProviderPort } from './sms-provider.port';
import { SmsHookService } from './sms-hook.service';

/**
 * Supabase Auth HTTP hooks (Plan 01 §3.1). Called on the Cloud Run URL directly; authenticated by
 * the Standard Webhooks signature, not by a user token. Replies are always `application/json`.
 */
@ApiExcludeController()
@Controller('internal/auth-hooks')
export class AuthHooksController {
  constructor(private readonly hook: SmsHookService) {}

  @Public()
  @Post('send-sms')
  async sendSms(@Req() request: RawBodyRequest<ApiRequest>, @Res() response: Response): Promise<void> {
    const reply = await this.hook.handle(
      {
        id: request.header('webhook-id'),
        timestamp: request.header('webhook-timestamp'),
        signature: request.header('webhook-signature'),
      },
      request.rawBody,
    );
    if (reply.retryAfterSec) response.setHeader('retry-after', String(reply.retryAfterSec));
    response.status(reply.status).type('application/json').send(JSON.stringify(reply.body));
  }
}

/**
 * Local/e2e only: the latest code the mock provider "sent" to a number. 404 in hosted environments
 * and whenever SMS_PROVIDER is not `mock`, so it can never expose real codes.
 */
@ApiExcludeController()
@Controller('internal/dev')
export class DevSmsController {
  constructor(
    @Inject(API_ENV) private readonly env: ApiEnv,
    @Inject(SMS_PROVIDER) private readonly provider: SmsProviderPort,
  ) {}

  @Public()
  @Get('sms')
  latest(@Query('phone') phone: string | undefined, @Req() request: ApiRequest) {
    if (isHostedEnvironment(this.env) || !(this.provider instanceof MockSmsProvider) || !this.provider.recordsCodes) throw notFound();
    const e164 = phone ? normaliseIndianMobile(phone) : null;
    const record = e164 ? this.provider.latestFor(e164) : null;
    if (!record) throw notFound('No code was sent to this number in the last 15 minutes.');
    return envelope(request, { phone: record.phoneE164, otp: record.otp, sentAt: record.sentAt.toISOString() });
  }
}

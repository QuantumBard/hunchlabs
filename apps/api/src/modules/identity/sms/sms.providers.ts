import { Logger, type Provider } from '@nestjs/common';
import { type ApiEnv, isHostedEnvironment } from '@hunchlabs/config';

import { API_ENV } from '../../../config/api-config.module';
import { MockSmsProvider } from './mock-sms.provider';
import { Msg91SmsProvider } from './msg91-sms.provider';
import { SMS_PROVIDER, type SmsProviderPort } from './sms-provider.port';
import { PrismaSmsSendLog, SMS_SEND_LOG } from './sms-send-log';

/**
 * `SMS_PROVIDER=msg91` with incomplete configuration fails fast at boot in hosted environments;
 * locally it logs and falls back to the mock so a half-filled `.env` cannot take the dev API down.
 */
export function createSmsProvider(env: ApiEnv): SmsProviderPort {
  const hosted = isHostedEnvironment(env);
  if (env.SMS_PROVIDER === 'msg91') {
    try {
      return new Msg91SmsProvider({
        authKey: env.MSG91_AUTH_KEY ?? '',
        templateId: env.MSG91_OTP_TEMPLATE_ID ?? '',
        dltTemplateId: env.MSG91_DLT_TEMPLATE_ID ?? '',
        senderId: env.MSG91_SENDER_ID,
        timeoutMs: env.SMS_PROVIDER_TIMEOUT_MS,
      });
    } catch (error) {
      if (hosted) throw error;
      new Logger('SmsProvider').error(`${(error as Error).message}; using the mock SMS provider locally`);
    }
  }
  return new MockSmsProvider({ recordCodes: !hosted });
}

export const SMS_PROVIDERS: Provider[] = [
  { provide: SMS_PROVIDER, inject: [API_ENV], useFactory: createSmsProvider },
  { provide: SMS_SEND_LOG, useClass: PrismaSmsSendLog },
];

import { Global, Logger, Module } from '@nestjs/common';
import { type ApiEnv, isHostedEnvironment } from '@hunchlabs/config';

import { API_ENV } from '../../config/api-config.module';
import { AdminIdentityModule } from '../admin-identity/admin-identity.module';
import { GrowthAdminController } from './controllers/growth-admin.controller';
import { InviteCodesController } from './controllers/invite-codes.controller';
import { ReferralsController } from './controllers/referrals.controller';
import { WaitlistController } from './controllers/waitlist.controller';
import { GROWTH_CLOCK, GROWTH_RATE_LIMITER, TURNSTILE_VERIFIER } from './growth.tokens';
import { PublicFormProtection } from './public-form/public-form-protection.service';
import { MemoryRateLimiter } from './public-form/rate-limiter';
import { CloudflareTurnstileVerifier, DisabledTurnstileVerifier, type TurnstileVerifier } from './public-form/turnstile';
import { InviteCodeService } from './services/invite-code.service';
import { ReferralService } from './services/referral.service';
import { WaitlistService } from './services/waitlist.service';

/**
 * Growth (Plan 03 G1/G2/G9): platform waitlist, invite codes, referral codes and attribution.
 * Global so identity's bootstrap and organisation creation can inject `ReferralService` /
 * `InviteCodeService` (e.g. `referrals.attributeInTx`, `referrals.linkOrganisation`), and other
 * public forms can reuse `PublicFormProtection`.
 */
@Global()
@Module({
  // StaffSessionGuard (via @AdminRoutes on GrowthAdminController) lives in AdminIdentityModule.
  imports: [AdminIdentityModule],
  controllers: [WaitlistController, InviteCodesController, ReferralsController, GrowthAdminController],
  providers: [
    {
      provide: TURNSTILE_VERIFIER,
      inject: [API_ENV],
      useFactory: (env: ApiEnv): TurnstileVerifier => {
        if (env.TURNSTILE_SECRET_KEY) return new CloudflareTurnstileVerifier(env.TURNSTILE_SECRET_KEY);
        if (isHostedEnvironment(env)) {
          new Logger('GrowthModule').warn('TURNSTILE_SECRET_KEY is not set: public forms rely on throttling only.');
        }
        return new DisabledTurnstileVerifier();
      },
    },
    { provide: GROWTH_RATE_LIMITER, useFactory: () => new MemoryRateLimiter() },
    { provide: GROWTH_CLOCK, useValue: () => new Date() },
    PublicFormProtection,
    WaitlistService,
    ReferralService,
    InviteCodeService,
  ],
  exports: [PublicFormProtection, WaitlistService, ReferralService, InviteCodeService],
})
export class GrowthModule {}

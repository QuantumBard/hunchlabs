import { Body, Controller, Get, HttpCode, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedActor, TenantContext } from '@hunchlabs/auth';
import {
  type AttributeReferralInput,
  attributeReferralSchema,
  type ReferralCodeQuery,
  referralCodeQuerySchema,
} from '@hunchlabs/contracts';

import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import type { ApiRequest } from '../../../common/request';
import { envelope } from '../../../common/response';
import { CurrentActor, CurrentTenant, RequirePermissions } from '../../identity/decorators';
import { PublicFormProtection } from '../public-form/public-form-protection.service';
import { ReferralService } from '../services/referral.service';

/** Referral attempts per user per hour. */
const ATTRIBUTE_LIMIT = { limit: 20, windowSec: 3_600 } as const;

@ApiTags('growth')
@ApiBearerAuth()
@Controller()
export class ReferralsController {
  constructor(
    private readonly referrals: ReferralService,
    private readonly protection: PublicFormProtection,
  ) {}

  /** `GET /v1/referrals/code`: the signed-in user's own code and share URL. */
  @Get('referrals/code')
  async myCode(
    @CurrentActor() actor: AuthenticatedActor,
    @Query(new ZodValidationPipe(referralCodeQuerySchema)) query: ReferralCodeQuery,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.referrals.codeForUser(actor.userId, query.programme));
  }

  /** `POST /v1/referrals/attribute`: who referred the signed-in user (recorded once, no reward here). */
  @Post('referrals/attribute')
  @HttpCode(200)
  async attribute(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(attributeReferralSchema)) input: AttributeReferralInput,
    @Req() request: ApiRequest,
  ) {
    await this.protection.throttleSubject('referral_attribute', actor.userId, ATTRIBUTE_LIMIT.limit, ATTRIBUTE_LIMIT.windowSec);
    return envelope(request, await this.referrals.attribute(actor.userId, input.code));
  }

  /** `GET /v1/organisations/:organisationId/referral-code`: the brand's seller-refers-seller code. */
  @Get('organisations/:organisationId/referral-code')
  @RequirePermissions('seller_profile:read')
  async organisationCode(@CurrentTenant() tenant: TenantContext, @Req() request: ApiRequest) {
    return envelope(request, await this.referrals.codeForOrganisation(tenant.organisationId));
  }
}

import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedActor } from '@hunchlabs/auth';
import { type RedeemInviteCodeInput, redeemInviteCodeSchema } from '@hunchlabs/contracts';

import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import type { ApiRequest } from '../../../common/request';
import { envelope } from '../../../common/response';
import { CurrentActor } from '../../identity/decorators';
import { InviteCodeService } from '../services/invite-code.service';

@ApiTags('growth')
@ApiBearerAuth()
@Controller('invite-codes')
export class InviteCodesController {
  constructor(private readonly invites: InviteCodeService) {}

  /** Redeem a cohort invite; a SELLER code unlocks seller onboarding (`sellerAccessGranted`). */
  @Post('redeem')
  @HttpCode(200)
  async redeem(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(redeemInviteCodeSchema)) input: RedeemInviteCodeInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.invites.redeem(actor.userId, input.code, request.requestId ?? 'req_unknown'));
  }
}

import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import type { AuthenticatedActor } from '@hunchlabs/auth';
import {
  type AdminCreateInviteCodesInput,
  type AdminInviteCodeListQuery,
  type AdminInviteWaitlistCohortInput,
  type AdminWaitlistQuery,
  adminCreateInviteCodesSchema,
  adminInviteCodeListQuerySchema,
  adminInviteWaitlistCohortSchema,
  adminWaitlistQuerySchema,
} from '@hunchlabs/contracts';

import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import type { ApiRequest } from '../../../common/request';
import { envelope } from '../../../common/response';
import { AdminRoutes } from '../../admin-identity/admin-routes.decorator';
import { CurrentActor, RequirePlatformPermissions } from '../../identity/decorators';
import { InviteCodeService } from '../services/invite-code.service';
import { WaitlistService } from '../services/waitlist.service';

/** Staff growth ops (Plan 03 §7.3 cohorts, G1). Granting seller access is seller management. */
// Staff guard chain shared by every /v1/admin/* controller: staff role, aal2, 12 h / 60 min sessions.
@AdminRoutes('growth-admin')
@Controller('admin')
@RequirePlatformPermissions('admin.seller:manage')
export class GrowthAdminController {
  constructor(
    private readonly waitlist: WaitlistService,
    private readonly invites: InviteCodeService,
  ) {}

  @Get('waitlist')
  async listWaitlist(@Query(new ZodValidationPipe(adminWaitlistQuerySchema)) query: AdminWaitlistQuery, @Req() request: ApiRequest) {
    return envelope(request, await this.waitlist.list(query));
  }

  @Post('waitlist/invitations')
  @HttpCode(200)
  async inviteCohort(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(adminInviteWaitlistCohortSchema)) input: AdminInviteWaitlistCohortInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.invites.inviteCohort(input, { actorId: actor.userId, requestId: request.requestId ?? 'req_unknown' }));
  }

  @Get('invite-codes')
  async listInviteCodes(@Query(new ZodValidationPipe(adminInviteCodeListQuerySchema)) query: AdminInviteCodeListQuery, @Req() request: ApiRequest) {
    return envelope(request, await this.invites.list(query));
  }

  @Post('invite-codes')
  async createInviteCodes(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(adminCreateInviteCodesSchema)) input: AdminCreateInviteCodesInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.invites.create(input, { actorId: actor.userId, requestId: request.requestId ?? 'req_unknown' }));
  }

  @Post('invite-codes/:inviteCodeId/disable')
  @HttpCode(200)
  async disableInviteCode(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('inviteCodeId', new ParseUUIDPipe()) inviteCodeId: string,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.invites.disable(inviteCodeId, { actorId: actor.userId, requestId: request.requestId ?? 'req_unknown' }));
  }
}

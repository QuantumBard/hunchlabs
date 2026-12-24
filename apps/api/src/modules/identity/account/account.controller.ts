import { Body, Controller, Delete, Get, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedActor } from '@hunchlabs/auth';
import {
  type ContactChangeIntentInput,
  contactChangeIntentSchema,
  type RequestAccountDeletionInput,
  requestAccountDeletionSchema,
  requestDataExportSchema,
} from '@hunchlabs/contracts';

import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import type { ApiRequest } from '../../../common/request';
import { envelope } from '../../../common/response';
import { CurrentActor, RequireRecentAuth } from '../decorators';
import { AccountService, type RequestContext } from './account.service';

/** `/v1/me/*` account endpoints for `/account/**` (Plan 01 T14, §15.3). */
@ApiTags('identity')
@ApiBearerAuth()
@Controller('me')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Get('sessions')
  async sessions(@CurrentActor() actor: AuthenticatedActor, @Req() request: ApiRequest) {
    return envelope(request, await this.account.sessions(actor, request.accessToken!, contextOf(request)));
  }

  @Get('identities')
  async identities(@Req() request: ApiRequest) {
    return envelope(request, await this.account.identities(request.accessToken!));
  }

  @Get('data-requests')
  async dataRequests(@CurrentActor() actor: AuthenticatedActor, @Req() request: ApiRequest) {
    return envelope(request, await this.account.dataRequests(actor.userId));
  }

  @Post('data-export')
  @HttpCode(202)
  async dataExport(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(requestDataExportSchema)) _input: Record<string, never>,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.account.requestExport(actor.userId, contextOf(request)));
  }

  @Get('deletion-request')
  async deletionStatus(@CurrentActor() actor: AuthenticatedActor, @Req() request: ApiRequest) {
    return envelope(request, await this.account.deletionStatus(actor.userId));
  }

  @Post('deletion-request')
  @HttpCode(200)
  @RequireRecentAuth()
  async requestDeletion(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(requestAccountDeletionSchema)) input: RequestAccountDeletionInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.account.requestDeletion(actor.userId, input, contextOf(request)));
  }

  @Delete('deletion-request')
  async cancelDeletion(@CurrentActor() actor: AuthenticatedActor, @Req() request: ApiRequest) {
    return envelope(request, await this.account.cancelDeletion(actor.userId, contextOf(request)));
  }

  /** Checked by the browser before Supabase `updateUser({ email | phone })`. */
  @Post('contact-change-intent')
  @HttpCode(200)
  @RequireRecentAuth()
  async contactChangeIntent(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(contactChangeIntentSchema)) input: ContactChangeIntentInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.account.contactChangeAllowance(actor.userId, input.field));
  }
}

function contextOf(request: ApiRequest): RequestContext {
  return { requestId: request.requestId ?? 'req_unknown', userAgent: request.header('user-agent') ?? null, ip: request.ip ?? null };
}

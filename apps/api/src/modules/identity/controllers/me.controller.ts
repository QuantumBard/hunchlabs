import { Body, Controller, Get, HttpCode, Patch, Post, Put, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedActor } from '@hunchlabs/auth';
import {
  type BootstrapMeInput,
  bootstrapMeSchema,
  type RecordConsentInput,
  recordConsentSchema,
  type UpdateBuyerProfileInput,
  updateBuyerProfileSchema,
  type UpdateMeInput,
  updateMeSchema,
} from '@hunchlabs/contracts';
import type { Response } from 'express';

import { forbidden } from '../../../common/errors/api.exception';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import type { ApiRequest } from '../../../common/request';
import { envelope } from '../../../common/response';
import { PiiHasher } from '../../../infrastructure/platform/pii-hasher.service';
import { AllowWithoutConsent, CurrentActor } from '../decorators';
import { ConsentService, type ConsentEvidence } from '../services/consent.service';
import { MeService } from '../services/me.service';

@ApiTags('identity')
@ApiBearerAuth()
@Controller('me')
export class MeController {
  constructor(
    private readonly me: MeService,
    private readonly consents: ConsentService,
    private readonly hasher: PiiHasher,
  ) {}

  /** Works before provisioning (`provisioned: false`) so the client can route to consent. */
  @Get()
  @AllowWithoutConsent()
  async get(@CurrentActor() actor: AuthenticatedActor, @Req() request: ApiRequest) {
    return envelope(request, await this.me.get(actor));
  }

  /** JIT provisioning with Terms + Privacy + 18+ (201 on creation, 200 when already provisioned). */
  @Post('bootstrap')
  @AllowWithoutConsent()
  async bootstrap(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(bootstrapMeSchema)) input: BootstrapMeInput,
    @Req() request: ApiRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { me, created } = await this.me.bootstrap(actor, request.accessToken!, input, this.evidence(request, input.locale));
    response.status(created ? 201 : 200);
    return envelope(request, me);
  }

  @Patch()
  async update(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(updateMeSchema)) input: UpdateMeInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.me.update(actor, input));
  }

  @Get('consents')
  @AllowWithoutConsent()
  async listConsents(@CurrentActor() actor: AuthenticatedActor, @Req() request: ApiRequest) {
    return envelope(request, await this.consents.list(actor.userId));
  }

  /** Grant or withdraw a consent (re-consent to a new Terms/Privacy version goes here too). */
  @Post('consents')
  @HttpCode(200)
  @AllowWithoutConsent()
  async recordConsent(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(recordConsentSchema)) input: RecordConsentInput,
    @Req() request: ApiRequest,
  ) {
    if (!actor.provisioned) {
      throw forbidden('ACCOUNT_NOT_PROVISIONED', 'Finish creating your account first.', { next: 'POST /v1/me/bootstrap' });
    }
    return envelope(request, await this.consents.record(actor.userId, input, this.evidence(request)));
  }

  @Get('buyer-profile')
  async getBuyerProfile(@CurrentActor() actor: AuthenticatedActor, @Req() request: ApiRequest) {
    return envelope(request, await this.me.getBuyerProfile(actor.userId));
  }

  @Put('buyer-profile')
  async updateBuyerProfile(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(updateBuyerProfileSchema)) input: UpdateBuyerProfileInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.me.updateBuyerProfile(actor.userId, input));
  }

  private evidence(request: ApiRequest, locale?: string): ConsentEvidence {
    return {
      ipHash: this.hasher.hashOptional(request.ip),
      userAgentHash: this.hasher.hashOptional(request.header('user-agent')),
      locale: locale ?? request.header('accept-language')?.split(',')[0]?.trim() ?? null,
    };
  }
}

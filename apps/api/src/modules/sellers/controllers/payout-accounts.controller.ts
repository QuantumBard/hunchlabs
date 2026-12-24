import { Body, Controller, Get, Param, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import type { TenantContext } from '@hunchlabs/auth';
import {
  type AcceptAgreementInput,
  acceptAgreementSchema,
  type CreatePayoutAccountInput,
  createPayoutAccountSchema,
  sellerAgreementCodeSchema,
} from '@hunchlabs/contracts';
import type { Response } from 'express';

import { notFound } from '../../../common/errors/api.exception';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import type { ApiRequest } from '../../../common/request';
import { envelope } from '../../../common/response';
import { PiiHasher } from '../../../infrastructure/platform/pii-hasher.service';
import { CurrentTenant, RequirePermission, RequireStepUp } from '../../identity/decorators';
import { AgreementsService } from '../services/agreements.service';
import { PayoutAccountsService } from '../services/payout-accounts.service';
import { requestEvidence } from '../shared/evidence';
import { requestIdOf, requireIdempotencyKey } from '../shared/http';
import { IdempotencyService } from '../shared/idempotency.service';

/** `/v1/payout-accounts` (Plan 02 §11.1). */
@ApiTags('sellers')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Organisation-Id', required: true })
@Controller('payout-accounts')
export class PayoutAccountsController {
  constructor(
    private readonly accounts: PayoutAccountsService,
    private readonly idempotency: IdempotencyService,
  ) {}

  /** Masked view. */
  @Get()
  @RequirePermission('finance:read')
  async list(@CurrentTenant() tenant: TenantContext, @Req() request: ApiRequest) {
    return envelope(request, await this.accounts.list(tenant.organisationId));
  }

  /** 🔑⬆ OWNER: penny-drop + name match; a replaced account starts the cooling-off window. */
  @Post()
  @RequirePermission('payout_account:manage')
  @RequireStepUp('CHANGE_PAYOUT_ACCOUNT')
  async create(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(createPayoutAccountSchema)) input: CreatePayoutAccountInput,
    @Req() request: ApiRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const key = requireIdempotencyKey(request);
    const result = await this.idempotency.run(
      { actorId: tenant.userId, operation: `payout_account.create:${tenant.organisationId}`, key, request: input },
      async () => ({ status: 201, data: await this.accounts.create(tenant, input, requestIdOf(request)) }),
    );
    response.status(result.status);
    if (result.replayed) response.setHeader('Idempotent-Replayed', 'true');
    return envelope(request, result.data);
  }
}

/** `/v1/agreements*` (Plan 02 §11.1). */
@ApiTags('sellers')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Organisation-Id', required: true })
@Controller('agreements')
export class AgreementsController {
  constructor(
    private readonly agreements: AgreementsService,
    private readonly hasher: PiiHasher,
  ) {}

  @Get()
  @RequirePermission('seller_profile:read')
  async status(@CurrentTenant() tenant: TenantContext, @Req() request: ApiRequest) {
    return envelope(request, await this.agreements.status(tenant.organisationId));
  }

  /** OWNER/ADMIN (`workspace:manage`). */
  @Post(':code/accept')
  @RequirePermission('workspace:manage')
  async accept(
    @CurrentTenant() tenant: TenantContext,
    @Param('code') rawCode: string,
    @Body(new ZodValidationPipe(acceptAgreementSchema)) input: AcceptAgreementInput,
    @Req() request: ApiRequest,
  ) {
    const code = sellerAgreementCodeSchema.safeParse(rawCode);
    if (!code.success) throw notFound('Unknown agreement.');
    return envelope(request, await this.agreements.accept(tenant, code.data, input, requestEvidence(request, this.hasher), requestIdOf(request)));
  }
}

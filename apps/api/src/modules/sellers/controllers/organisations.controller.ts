import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedActor, TenantContext } from '@hunchlabs/auth';
import {
  type CreateOrganisationInput,
  createOrganisationSchema,
  type SlugAvailabilityQuery,
  slugAvailabilityQuerySchema,
  type UpdateOrganisationInput,
  updateOrganisationSchema,
} from '@hunchlabs/contracts';

import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import type { ApiRequest } from '../../../common/request';
import { envelope } from '../../../common/response';
import { CurrentActor, CurrentTenant, RequirePermission, RequireVerified } from '../../identity/decorators';
import { OrganisationsService } from '../services/organisations.service';
import { requestIdOf } from '../shared/http';

/** `/v1/organisations*` (Plan 02 §11.1). */
@ApiTags('sellers')
@ApiBearerAuth()
@Controller('organisations')
export class OrganisationsController {
  constructor(private readonly organisations: OrganisationsService) {}

  /** Creates the organisation, its OWNER membership and a NOT_STARTED seller profile. */
  @Post()
  @RequireVerified('phone', 'email')
  async create(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(createOrganisationSchema)) input: CreateOrganisationInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.organisations.create(actor, input, requestIdOf(request)));
  }

  /** Declared before `:organisationId` so the literal path wins. */
  @Get('slug-availability')
  async slugAvailability(@Query(new ZodValidationPipe(slugAvailabilityQuerySchema)) query: SlugAvailabilityQuery, @Req() request: ApiRequest) {
    return envelope(request, await this.organisations.slugAvailability(query.slug));
  }

  @Get(':organisationId')
  @RequirePermission('member:read')
  async get(@Param('organisationId', ParseUUIDPipe) organisationId: string, @Req() request: ApiRequest) {
    return envelope(request, await this.organisations.get(organisationId));
  }

  @Patch(':organisationId')
  @RequirePermission('workspace:manage')
  async update(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(updateOrganisationSchema)) input: UpdateOrganisationInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.organisations.update(tenant, input, requestIdOf(request)));
  }
}

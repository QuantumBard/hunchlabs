import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import type { TenantContext } from '@hunchlabs/auth';
import {
  type AttachKybDocumentInput,
  attachKybDocumentSchema,
  cinCheckRequestSchema,
  fssaiCheckRequestSchema,
  gstinCheckRequestSchema,
  panCheckRequestSchema,
  type SubmitSellerProfileInput,
  submitSellerProfileSchema,
  udyamCheckRequestSchema,
  type UpdateSellerProfileInput,
  updateSellerProfileSchema,
  type UpsertComplianceLicenceInput,
  upsertComplianceLicenceSchema,
} from '@hunchlabs/contracts';
import type { ZodTypeAny } from 'zod';

import { notFound } from '../../../common/errors/api.exception';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import type { ApiRequest } from '../../../common/request';
import { envelope } from '../../../common/response';
import { CurrentTenant, RequirePermission } from '../../identity/decorators';
import { KybDocumentsService } from '../services/kyb-documents.service';
import { type KycCheckRoute, SellerProfileService } from '../services/seller-profile.service';
import { requestIdOf } from '../shared/http';

const CHECK_SCHEMAS: Readonly<Record<KycCheckRoute, ZodTypeAny>> = {
  pan: panCheckRequestSchema,
  gstin: gstinCheckRequestSchema,
  cin: cinCheckRequestSchema,
  udyam: udyamCheckRequestSchema,
  fssai: fssaiCheckRequestSchema,
};

/** `/v1/seller-profile*` (Plan 02 §11.1); the organisation comes from `X-Organisation-Id`. */
@ApiTags('sellers')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Organisation-Id', required: true })
@Controller('seller-profile')
export class SellerProfileController {
  constructor(
    private readonly profiles: SellerProfileService,
    private readonly documents: KybDocumentsService,
  ) {}

  @Get()
  @RequirePermission('seller_profile:read')
  async get(@CurrentTenant() tenant: TenantContext, @Req() request: ApiRequest) {
    return envelope(request, await this.profiles.get(tenant.organisationId));
  }

  /** Drafts allowed; a material change on a VERIFIED profile sends it back to IN_REVIEW. */
  @Patch()
  @RequirePermission('seller_profile:manage')
  async update(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(updateSellerProfileSchema)) input: UpdateSellerProfileInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.profiles.update(tenant, input, requestIdOf(request)));
  }

  @Get('checks')
  @RequirePermission('seller_profile:read')
  async checks(@CurrentTenant() tenant: TenantContext, @Req() request: ApiRequest) {
    return envelope(request, await this.profiles.listChecks(tenant.organisationId));
  }

  /** Synchronous provider check; 5 per day per check type. */
  @Post('checks/:type')
  @HttpCode(200)
  @RequirePermission('seller_profile:manage')
  async runCheck(@CurrentTenant() tenant: TenantContext, @Param('type') type: string, @Body() body: unknown, @Req() request: ApiRequest) {
    const schema = CHECK_SCHEMAS[type as KycCheckRoute];
    if (!schema) throw notFound('Unknown check type.');
    const input = new ZodValidationPipe(schema).transform(body ?? {});
    return envelope(request, await this.profiles.runCheck(tenant, type as KycCheckRoute, input as never, requestIdOf(request)));
  }

  @Get('documents')
  @RequirePermission('seller_profile:read')
  async listDocuments(@CurrentTenant() tenant: TenantContext, @Req() request: ApiRequest) {
    return envelope(request, await this.documents.list(tenant.organisationId));
  }

  @Post('documents')
  @RequirePermission('seller_profile:manage')
  async attachDocument(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(attachKybDocumentSchema)) input: AttachKybDocumentInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.documents.attach(tenant, input, requestIdOf(request)));
  }

  /** Identity documents are PII: only members who manage the profile can open them (audited). */
  @Get('documents/:documentId/url')
  @RequirePermission('seller_profile:manage')
  async documentUrl(
    @CurrentTenant() tenant: TenantContext,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.documents.documentUrl(tenant, documentId, requestIdOf(request)));
  }

  @Get('licences')
  @RequirePermission('seller_profile:read')
  async listLicences(@CurrentTenant() tenant: TenantContext, @Req() request: ApiRequest) {
    return envelope(request, await this.documents.listLicences(tenant.organisationId));
  }

  @Post('licences')
  @HttpCode(200)
  @RequirePermission('seller_profile:manage')
  async upsertLicence(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(upsertComplianceLicenceSchema)) input: UpsertComplianceLicenceInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.documents.upsertLicence(tenant, input, requestIdOf(request)));
  }

  @Get('verification')
  @RequirePermission('seller_profile:read')
  async verification(@CurrentTenant() tenant: TenantContext, @Req() request: ApiRequest) {
    return envelope(request, await this.profiles.verification(tenant.organisationId));
  }

  /** OWNER only: validates the checklist (§3.5) and opens `ModerationCase(SELLER_KYB)`. */
  @Post('submit')
  @HttpCode(200)
  @RequirePermission('seller_profile:manage')
  async submit(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(submitSellerProfileSchema)) input: SubmitSellerProfileInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.profiles.submit(tenant, input, requestIdOf(request)));
  }
}

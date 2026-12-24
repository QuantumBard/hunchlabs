import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  type PublicBatchListQuery,
  publicBatchListQuerySchema,
  type RegisterInterestInput,
  registerInterestSchema,
  type ServiceabilityQuery,
  serviceabilityQuerySchema,
  type WithdrawInterestInput,
  withdrawInterestSchema,
} from '@hunchlabs/contracts';

import { notFound, unauthorized } from '../../common/errors/api.exception';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { ApiRequest } from '../../common/request';
import { envelope } from '../../common/response';
import { PiiHasher } from '../../infrastructure/platform/pii-hasher.service';
import { requestMeta } from '../growth/controllers/request-meta';
import { Public, SUPABASE_JWT_VERIFIER } from '../identity';
import { type SupabaseJwtVerifier, TokenVerificationError } from '../identity/jwt/supabase-jwt.verifier';
import { ActorService } from '../identity/services/actor.service';
import { paginated } from '../sellers/shared/http';
import { BatchInterestService, type InterestViewer } from './batch-interest.service';
import { PublicBatchesService } from './public-batches.service';

const BEARER = /^Bearer ([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]*)$/;
const PUBLIC_CODE = /^[A-Za-z0-9]{8}$/;

/** Public storefront (Plan 02 §11.5). No auth; responses never carry buyer or KYB data. */
@ApiTags('public')
@Public()
@Controller('public')
export class PublicController {
  constructor(
    private readonly batches: PublicBatchesService,
    private readonly interests: BatchInterestService,
    private readonly hasher: PiiHasher,
    @Inject(SUPABASE_JWT_VERIFIER) private readonly verifier: SupabaseJwtVerifier,
    private readonly actors: ActorService,
  ) {}

  @Get('batches')
  async list(@Query(new ZodValidationPipe(publicBatchListQuerySchema)) query: PublicBatchListQuery, @Req() request: ApiRequest) {
    const { data, page } = await this.batches.list(query);
    return paginated(request, data, page);
  }

  @Get('batches/:batchId')
  async batch(@Param('batchId', ParseUUIDPipe) batchId: string, @Req() request: ApiRequest) {
    return envelope(request, await this.batches.batch(batchId));
  }

  @Get('batches/:batchId/serviceability')
  async serviceability(
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Query(new ZodValidationPipe(serviceabilityQuerySchema)) query: ServiceabilityQuery,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.batches.serviceability(batchId, query.pincode));
  }

  @Post('batches/:batchId/interest')
  @HttpCode(200)
  async registerBatchInterest(
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body(new ZodValidationPipe(registerInterestSchema)) input: RegisterInterestInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.interests.register({ batchId }, input, await this.viewer(request), requestMeta(request, this.hasher)));
  }

  @Delete('batches/:batchId/interest')
  @HttpCode(204)
  async withdrawBatchInterest(
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body(new ZodValidationPipe(withdrawInterestSchema)) input: WithdrawInterestInput,
    @Req() request: ApiRequest,
  ) {
    await this.interests.withdraw({ batchId }, input, await this.viewer(request), requestMeta(request, this.hasher));
  }

  @Post('products/:productId/interest')
  @HttpCode(200)
  async registerProductInterest(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body(new ZodValidationPipe(registerInterestSchema)) input: RegisterInterestInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.interests.register({ productId }, input, await this.viewer(request), requestMeta(request, this.hasher)));
  }

  @Delete('products/:productId/interest')
  @HttpCode(204)
  async withdrawProductInterest(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body(new ZodValidationPipe(withdrawInterestSchema)) input: WithdrawInterestInput,
    @Req() request: ApiRequest,
  ) {
    await this.interests.withdraw({ productId }, input, await this.viewer(request), requestMeta(request, this.hasher));
  }

  @Get('brands/:orgSlug')
  async brand(@Param('orgSlug') orgSlug: string, @Req() request: ApiRequest) {
    return envelope(request, await this.batches.brand(orgSlug));
  }

  @Get('brands/:orgSlug/track-record')
  async trackRecord(@Param('orgSlug') orgSlug: string, @Req() request: ApiRequest) {
    return envelope(request, await this.batches.trackRecord(orgSlug));
  }

  @Get('brands/:orgSlug/products/:productSlug')
  async product(@Param('orgSlug') orgSlug: string, @Param('productSlug') productSlug: string, @Req() request: ApiRequest) {
    return envelope(request, await this.batches.product(orgSlug, productSlug));
  }

  /** Share-code resolution for `/b/:code` links. */
  @Get('b/:publicCode')
  async byPublicCode(@Param('publicCode') publicCode: string, @Req() request: ApiRequest) {
    if (!PUBLIC_CODE.test(publicCode)) throw notFound('Batch not found.');
    return envelope(request, await this.batches.byPublicCode(publicCode));
  }

  /** Optional sign-in: a bad token is a 401 (so the client refreshes); none is anonymous. */
  private async viewer(request: ApiRequest): Promise<InterestViewer | null> {
    const header = request.header('authorization');
    if (!header) return null;
    const match = BEARER.exec(header.trim());
    if (!match?.[1]) throw unauthorized('AUTH_REQUIRED', 'Your session is invalid. Sign in again.');
    try {
      const actor = await this.actors.resolve(await this.verifier.verify(match[1]));
      if (!actor.provisioned) return null;
      return { userId: actor.userId, email: actor.email, emailVerified: actor.emailVerified, phone: actor.phone, phoneVerified: actor.phoneVerified };
    } catch (error) {
      if (error instanceof TokenVerificationError) throw unauthorized('AUTH_REQUIRED', 'Your session is invalid or has expired. Sign in again.');
      throw error;
    }
  }
}

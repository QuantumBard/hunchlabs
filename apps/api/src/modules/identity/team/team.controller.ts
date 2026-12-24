import { Body, Controller, Delete, Get, HttpCode, Injectable, Param, Patch, type PipeTransform, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedActor, TenantContext } from '@hunchlabs/auth';
import {
  type AcceptInvitationInput,
  acceptInvitationSchema,
  type CreateInvitationInput,
  createInvitationSchema,
  invitationPreviewQuerySchema,
  type OwnershipTransferInput,
  ownershipTransferSchema,
  type UpdateMemberInput,
  updateMemberSchema,
} from '@hunchlabs/contracts';

import { ApiException, notFound } from '../../../common/errors/api.exception';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import type { ApiRequest } from '../../../common/request';
import { envelope } from '../../../common/response';
import { CurrentActor, CurrentTenant, Public, RequirePermission, RequireStepUp, RequireTenant } from '../decorators';
import { InvitationsService } from './invitations.service';
import { MembersService } from './members.service';
import { SlidingWindowLimiter } from './sliding-window-limiter';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Path ids that are not UUIDs read as "not found" (no 500 from a failed `::uuid` cast). */
@Injectable()
export class UuidParamPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (typeof value !== 'string' || !UUID.test(value)) throw notFound();
    return value.toLowerCase();
  }
}

/**
 * Team management (Plan 01 §5.3/§5.4, §15.3). Tenant from `:organisationId` (non-members get 404).
 * Guard order per route: tenant → permission → step-up (decorators listed bottom-up).
 */
@ApiTags('team')
@ApiBearerAuth()
@Controller('organisations/:organisationId')
export class TeamController {
  constructor(
    private readonly members: MembersService,
    private readonly invitations: InvitationsService,
  ) {}

  @Get('members')
  @RequirePermission('member:read')
  async listMembers(@CurrentTenant() tenant: TenantContext, @Req() request: ApiRequest) {
    return envelope(request, await this.members.list(tenant));
  }

  @Patch('members/:membershipId')
  @RequirePermission('member:manage')
  async changeRole(
    @CurrentTenant() tenant: TenantContext,
    @CurrentActor() actor: AuthenticatedActor,
    @Param('membershipId', UuidParamPipe) membershipId: string,
    @Body(new ZodValidationPipe(updateMemberSchema)) input: UpdateMemberInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.members.changeRole(tenant, actor, membershipId, input.role, requestIdOf(request)));
  }

  /** Remove a member, or leave the workspace (own membership). Privileged removals need step-up. */
  @Delete('members/:membershipId')
  @RequireTenant()
  async remove(
    @CurrentTenant() tenant: TenantContext,
    @CurrentActor() actor: AuthenticatedActor,
    @Param('membershipId', UuidParamPipe) membershipId: string,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.members.remove(tenant, actor, membershipId, requestIdOf(request)));
  }

  @Post('ownership-transfer')
  @HttpCode(200)
  @RequireStepUp('TRANSFER_OWNERSHIP')
  @RequirePermission('workspace:transfer_ownership')
  async transferOwnership(
    @CurrentTenant() tenant: TenantContext,
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(ownershipTransferSchema)) input: OwnershipTransferInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.members.transferOwnership(tenant, actor, input.toMembershipId.toLowerCase(), requestIdOf(request)));
  }

  @Get('invitations')
  @RequirePermission('member:read')
  async listInvitations(@CurrentTenant() tenant: TenantContext, @Req() request: ApiRequest) {
    return envelope(request, await this.invitations.list(tenant));
  }

  @Post('invitations')
  @RequirePermission('member:manage')
  async invite(
    @CurrentTenant() tenant: TenantContext,
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(createInvitationSchema)) input: CreateInvitationInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.invitations.create(tenant, actor, input, requestIdOf(request)));
  }

  @Post('invitations/:invitationId/resend')
  @HttpCode(200)
  @RequirePermission('member:manage')
  async resend(
    @CurrentTenant() tenant: TenantContext,
    @CurrentActor() actor: AuthenticatedActor,
    @Param('invitationId', UuidParamPipe) invitationId: string,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.invitations.resend(tenant, actor, invitationId, requestIdOf(request)));
  }

  @Delete('invitations/:invitationId')
  @RequirePermission('member:manage')
  async revoke(
    @CurrentTenant() tenant: TenantContext,
    @CurrentActor() actor: AuthenticatedActor,
    @Param('invitationId', UuidParamPipe) invitationId: string,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.invitations.revoke(tenant, actor, invitationId, requestIdOf(request)));
  }
}

/** Preview is public and per-IP limited (Plan 01 §15.7: 20 / 10 min). */
const PREVIEW_LIMIT = 20;
const PREVIEW_WINDOW_MS = 10 * 60_000;

/** Invitee side: `/auth/invite` preview (public, masked) and accept (signed in, e-mail must match). */
@ApiTags('team')
@Controller('invitations')
export class InvitationsController {
  private readonly previewLimiter = new SlidingWindowLimiter(PREVIEW_LIMIT, PREVIEW_WINDOW_MS);

  constructor(private readonly invitations: InvitationsService) {}

  @Get('preview')
  @Public()
  async preview(@Query(new ZodValidationPipe(invitationPreviewQuerySchema)) query: { token: string }, @Req() request: ApiRequest) {
    const verdict = this.previewLimiter.consume(request.ip ?? 'unknown');
    if (!verdict.allowed) {
      throw new ApiException(429, 'RATE_LIMITED', 'Too many requests. Try again in a few minutes.', { retryAfterSec: verdict.retryAfterSec });
    }
    return envelope(request, await this.invitations.preview(query.token));
  }

  @Post('accept')
  @HttpCode(200)
  @ApiBearerAuth()
  async accept(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(acceptInvitationSchema)) input: AcceptInvitationInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.invitations.accept(actor, input.token, requestIdOf(request)));
  }
}

function requestIdOf(request: ApiRequest): string {
  return request.requestId ?? 'req_unknown';
}

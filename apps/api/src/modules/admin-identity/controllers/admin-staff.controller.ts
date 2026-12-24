import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, Res } from '@nestjs/common';
import type { AuthenticatedActor } from '@hunchlabs/auth';
import {
  type DecideStaffApprovalInput,
  decideStaffApprovalSchema,
  type GrantPlatformRoleInput,
  grantPlatformRoleSchema,
  type PlatformRole,
  platformRoleSchema,
  type RevokePlatformRoleInput,
  revokePlatformRoleSchema,
  type StaffApprovalListQuery,
  staffApprovalListQuerySchema,
} from '@hunchlabs/contracts';
import type { Response } from 'express';

import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import type { ApiRequest } from '../../../common/request';
import { envelope } from '../../../common/response';
import { CurrentActor, RequirePlatformPermissions, RequireStepUp } from '../../identity/decorators';
import { AdminRoutes } from '../admin-routes.decorator';
import { StaffService } from '../services/staff.service';

const requestIdOf = (request: ApiRequest) => request.requestId ?? 'req_unknown';

/** `/v1/admin/staff*` — `admin.staff:manage` ⬆ (SUPER_ADMIN). */
@AdminRoutes('admin-staff')
@Controller('admin/staff')
export class AdminStaffController {
  constructor(private readonly staff: StaffService) {}

  @Get()
  @RequirePlatformPermissions('admin.staff:manage')
  async list(@CurrentActor() actor: AuthenticatedActor, @Req() request: ApiRequest) {
    return envelope(request, await this.staff.list(actor, requestIdOf(request)));
  }

  /** 201 GRANTED, or 202 PENDING_APPROVAL for SUPER_ADMIN (maker-checker). */
  @Post('grants')
  @RequirePlatformPermissions('admin.staff:manage')
  @RequireStepUp('MANAGE_STAFF')
  async grant(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(grantPlatformRoleSchema)) input: GrantPlatformRoleInput,
    @Req() request: ApiRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { status, result } = await this.staff.grant(actor, input, requestIdOf(request));
    response.status(status);
    return envelope(request, result);
  }

  @Get('grant-requests')
  @RequirePlatformPermissions('admin.staff:manage')
  async listGrantRequests(
    @CurrentActor() actor: AuthenticatedActor,
    @Query(new ZodValidationPipe(staffApprovalListQuerySchema)) query: StaffApprovalListQuery,
    @Req() request: ApiRequest,
  ) {
    const { data, page } = await this.staff.listGrantRequests(actor, query, requestIdOf(request));
    return { data, page, requestId: requestIdOf(request) };
  }

  @Post('grant-requests/:approvalId/approve')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.staff:manage')
  @RequireStepUp('MANAGE_STAFF')
  async approveGrant(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('approvalId', ParseUUIDPipe) approvalId: string,
    @Body(new ZodValidationPipe(decideStaffApprovalSchema)) input: DecideStaffApprovalInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.staff.approveGrant(actor, approvalId, input, requestIdOf(request)));
  }

  @Post('grant-requests/:approvalId/reject')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.staff:manage')
  async rejectGrant(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('approvalId', ParseUUIDPipe) approvalId: string,
    @Body(new ZodValidationPipe(decideStaffApprovalSchema)) input: DecideStaffApprovalInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.staff.rejectGrant(actor, approvalId, input, requestIdOf(request)));
  }

  @Post(':userId/roles/:role/revoke')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.staff:manage')
  @RequireStepUp('MANAGE_STAFF')
  async revoke(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Param('role', new ZodValidationPipe(platformRoleSchema)) role: PlatformRole,
    @Body(new ZodValidationPipe(revokePlatformRoleSchema)) input: RevokePlatformRoleInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.staff.revoke(actor, userId, role, input, requestIdOf(request)));
  }
}

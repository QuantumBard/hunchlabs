import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import type { AuthenticatedActor } from '@hunchlabs/auth';
import {
  type ApproveRecoveryRequestInput,
  approveRecoveryRequestSchema,
  type DecideStaffApprovalInput,
  decideStaffApprovalSchema,
  type StaffApprovalListQuery,
  staffApprovalListQuerySchema,
} from '@hunchlabs/contracts';

import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import type { ApiRequest } from '../../../common/request';
import { envelope } from '../../../common/response';
import { CurrentActor, RequirePlatformPermissions, RequireStepUp } from '../../identity/decorators';
import { AdminRoutes } from '../admin-routes.decorator';
import { RecoveryService } from '../services/recovery.service';

const requestIdOf = (request: ApiRequest) => request.requestId ?? 'req_unknown';

/** Checker step of support-assisted recovery (`admin.user:recover`; approval by a SUPER_ADMIN). */
@AdminRoutes('admin-recovery')
@Controller('admin/recovery-requests')
export class AdminRecoveryController {
  constructor(private readonly recovery: RecoveryService) {}

  @Get()
  @RequirePlatformPermissions('admin.user:recover')
  async list(
    @CurrentActor() actor: AuthenticatedActor,
    @Query(new ZodValidationPipe(staffApprovalListQuerySchema)) query: StaffApprovalListQuery,
    @Req() request: ApiRequest,
  ) {
    const { data, page } = await this.recovery.list(actor, query, requestIdOf(request));
    return { data, page, requestId: requestIdOf(request) };
  }

  /** ⬆ Approver ≠ requester ≠ target; the approver re-enters the new contact. */
  @Post(':approvalId/approve')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.user:recover')
  @RequireStepUp('RECOVER_USER')
  async approve(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('approvalId', ParseUUIDPipe) approvalId: string,
    @Body(new ZodValidationPipe(approveRecoveryRequestSchema)) input: ApproveRecoveryRequestInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.recovery.approve(actor, approvalId, input, requestIdOf(request)));
  }

  /** Reject (or, by the requester, cancel) with a reason. */
  @Post(':approvalId/reject')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.user:recover')
  async reject(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('approvalId', ParseUUIDPipe) approvalId: string,
    @Body(new ZodValidationPipe(decideStaffApprovalSchema)) input: DecideStaffApprovalInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.recovery.reject(actor, approvalId, input, requestIdOf(request)));
  }
}

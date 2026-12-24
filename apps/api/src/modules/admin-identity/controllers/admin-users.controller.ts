import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import type { AuthenticatedActor } from '@hunchlabs/auth';
import {
  type AdminUserSearchQuery,
  adminUserSearchQuerySchema,
  type CreateMfaResetRequestInput,
  createMfaResetRequestSchema,
  type CreateRecoveryRequestInput,
  createRecoveryRequestSchema,
  type ReactivateUserInput,
  reactivateUserSchema,
  type RevealUserPiiInput,
  revealUserPiiSchema,
  type SuspendUserInput,
  suspendUserSchema,
} from '@hunchlabs/contracts';

import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import type { ApiRequest } from '../../../common/request';
import { envelope } from '../../../common/response';
import { CurrentActor, RequirePlatformPermissions, RequireStepUp } from '../../identity/decorators';
import { AdminRoutes } from '../admin-routes.decorator';
import { AdminUsersService } from '../services/admin-users.service';
import { RecoveryService } from '../services/recovery.service';

const requestIdOf = (request: ApiRequest) => request.requestId ?? 'req_unknown';

/** `/v1/admin/users*` (Plan 01 §5.4, §15.3). Every call is audited. */
@AdminRoutes('admin-users')
@Controller('admin/users')
export class AdminUsersController {
  constructor(
    private readonly users: AdminUsersService,
    private readonly recovery: RecoveryService,
  ) {}

  /** Masked search: id, exact e-mail, exact phone, or part of a name. */
  @Get()
  @RequirePlatformPermissions('admin.user:read')
  async search(
    @CurrentActor() actor: AuthenticatedActor,
    @Query(new ZodValidationPipe(adminUserSearchQuerySchema)) query: AdminUserSearchQuery,
    @Req() request: ApiRequest,
  ) {
    const { data, page } = await this.users.search(actor, query, requestIdOf(request));
    return { data, page, requestId: requestIdOf(request) };
  }

  @Get(':userId')
  @RequirePlatformPermissions('admin.user:read')
  async detail(@CurrentActor() actor: AuthenticatedActor, @Param('userId', ParseUUIDPipe) userId: string, @Req() request: ApiRequest) {
    return envelope(request, await this.users.detail(actor, userId, requestIdOf(request)));
  }

  /** ⬆ Reveal name / e-mail / phone with a reason (audited). */
  @Post(':userId/pii-reveal')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.user:pii_reveal')
  @RequireStepUp('REVEAL_USER_PII')
  async revealPii(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body(new ZodValidationPipe(revealUserPiiSchema)) input: RevealUserPiiInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.users.revealPii(actor, userId, input, requestIdOf(request)));
  }

  @Post(':userId/suspend')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.user:suspend')
  @RequireStepUp('SUSPEND_USER')
  async suspend(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body(new ZodValidationPipe(suspendUserSchema)) input: SuspendUserInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.users.suspend(actor, userId, input, requestIdOf(request)));
  }

  @Post(':userId/reactivate')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.user:suspend')
  @RequireStepUp('SUSPEND_USER')
  async reactivate(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body(new ZodValidationPipe(reactivateUserSchema)) input: ReactivateUserInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.users.reactivate(actor, userId, input, requestIdOf(request)));
  }

  /** ⬆ Maker step of support-assisted recovery (Plan 01 §4.1). */
  @Post(':userId/recovery-requests')
  @RequirePlatformPermissions('admin.user:recover')
  @RequireStepUp('RECOVER_USER')
  async requestRecovery(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body(new ZodValidationPipe(createRecoveryRequestSchema)) input: CreateRecoveryRequestInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.recovery.create(actor, userId, input, requestIdOf(request)));
  }

  /** ⬆ Maker step of a lost-authenticator reset (Plan 01 §7.1); staff targets also need `admin.staff:manage`. */
  @Post(':userId/mfa-reset-requests')
  @RequirePlatformPermissions('admin.user:recover')
  @RequireStepUp('RECOVER_USER')
  async requestMfaReset(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body(new ZodValidationPipe(createMfaResetRequestSchema)) input: CreateMfaResetRequestInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.recovery.createMfaReset(actor, userId, input, requestIdOf(request)));
  }
}

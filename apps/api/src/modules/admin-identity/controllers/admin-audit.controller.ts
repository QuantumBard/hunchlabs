import { Controller, Get, Query, Req } from '@nestjs/common';
import type { AuthenticatedActor } from '@hunchlabs/auth';
import { type AdminAuditLogQuery, adminAuditLogQuerySchema, type AuditTrailQuery, auditTrailQuerySchema } from '@hunchlabs/contracts';

import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import type { ApiRequest } from '../../../common/request';
import { envelope } from '../../../common/response';
import { CurrentActor, RequirePlatformPermissions } from '../../identity/decorators';
import { AdminRoutes } from '../admin-routes.decorator';
import { AdminAuditService } from '../services/admin-audit.service';
import { StaffSessionService } from '../guards/staff-session.guard';

const requestIdOf = (request: ApiRequest) => request.requestId ?? 'req_unknown';

/** Full audit log (`admin.audit:read`) and per-resource decision trails. */
@AdminRoutes('admin-audit')
@Controller('admin/audit-logs')
export class AdminAuditController {
  constructor(private readonly auditView: AdminAuditService) {}

  @Get()
  @RequirePlatformPermissions('admin.audit:read')
  async list(
    @CurrentActor() actor: AuthenticatedActor,
    @Query(new ZodValidationPipe(adminAuditLogQuerySchema)) query: AdminAuditLogQuery,
    @Req() request: ApiRequest,
  ) {
    const { data, page } = await this.auditView.list(actor, query, requestIdOf(request));
    return { data, page, requestId: requestIdOf(request) };
  }

  /** Permission depends on the resource type (see AUDIT_TRAIL_PERMISSIONS). */
  @Get('trail')
  async trail(
    @CurrentActor() actor: AuthenticatedActor,
    @Query(new ZodValidationPipe(auditTrailQuerySchema)) query: AuditTrailQuery,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.auditView.trail(actor, query, requestIdOf(request)));
  }
}

/** `GET /v1/admin/session`: the caller's staff roles, permissions and session limits. */
@AdminRoutes('admin-session')
@Controller('admin/session')
export class AdminSessionController {
  constructor(private readonly sessions: StaffSessionService) {}

  @Get()
  async get(@CurrentActor() actor: AuthenticatedActor, @Req() request: ApiRequest) {
    return envelope(request, await this.sessions.describe(actor));
  }
}

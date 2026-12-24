import { Module } from '@nestjs/common';
import type { ApiEnv } from '@hunchlabs/config';

import { API_ENV } from '../../config/api-config.module';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AUTH_ADMIN_PORT, STAFF_APPROVAL_STORE, STAFF_SESSION_LIMITS_TOKEN } from './admin-identity.constants';
import { AdminAuditController, AdminSessionController } from './controllers/admin-audit.controller';
import { AdminRecoveryController } from './controllers/admin-recovery.controller';
import { AdminStaffController } from './controllers/admin-staff.controller';
import { AdminUsersController } from './controllers/admin-users.controller';
import type { StaffSessionLimits } from './domain/staff-session.policy';
import { StaffSessionGuard, StaffSessionService } from './guards/staff-session.guard';
import { PrismaStaffApprovalStore } from './infrastructure/approval.store';
import { createAuthAdminPort } from './infrastructure/auth-admin.port';
import { AdminAuditService } from './services/admin-audit.service';
import { AdminUsersService } from './services/admin-users.service';
import { RecoveryService } from './services/recovery.service';
import { StaffDirectory } from './services/staff-directory.service';
import { StaffService } from './services/staff.service';

/**
 * Staff identity administration (Plan 01 §7.3, T16): `/v1/admin/users*`, `/v1/admin/staff*`,
 * `/v1/admin/recovery-requests*`, `/v1/admin/audit-logs*`, `/v1/admin/session`.
 * Relies on the global IdentityModule (guards, auth facts) and PlatformModule (audit, outbox).
 */
@Module({
  controllers: [AdminUsersController, AdminRecoveryController, AdminStaffController, AdminAuditController, AdminSessionController],
  providers: [
    {
      provide: STAFF_SESSION_LIMITS_TOKEN,
      inject: [API_ENV],
      useFactory: (env: ApiEnv): StaffSessionLimits => ({ maxAgeSec: env.STAFF_SESSION_MAX_AGE_SEC, idleSec: env.STAFF_SESSION_IDLE_SEC }),
    },
    { provide: STAFF_APPROVAL_STORE, useClass: PrismaStaffApprovalStore },
    { provide: AUTH_ADMIN_PORT, inject: [API_ENV, PrismaService], useFactory: createAuthAdminPort },
    StaffSessionService,
    StaffSessionGuard,
    StaffDirectory,
    AdminAuditService,
    AdminUsersService,
    StaffService,
    RecoveryService,
  ],
  exports: [StaffSessionGuard, StaffSessionService],
})
export class AdminIdentityModule {}

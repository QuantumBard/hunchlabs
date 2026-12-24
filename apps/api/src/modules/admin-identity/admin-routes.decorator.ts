import { applyDecorators, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

import { MfaGuard } from '../identity/guards/mfa.guard';
import { StaffGuard } from '../identity/guards/staff.guard';
import { StaffSessionGuard } from './guards/staff-session.guard';

/**
 * Class-level baseline for every `/v1/admin/*` controller in this module, in this order:
 * StaffGuard (platform role → 403 STAFF_ONLY, aal2 → 401 MFA_REQUIRED), MfaGuard (explicit aal2,
 * Plan 01 §7.1) and StaffSessionGuard (12 h / 60 min, 401 SESSION_REVOKED). Routes add
 * `@RequirePlatformPermissions(...)` and `@RequireStepUp(...)` on top.
 */
export const AdminRoutes = (tag: string) => applyDecorators(ApiTags(tag), ApiBearerAuth(), UseGuards(StaffGuard, MfaGuard, StaffSessionGuard));

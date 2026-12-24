import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PlatformPermission } from '@hunchlabs/auth';

import { forbidden, unauthorized } from '../../../common/errors/api.exception';
import { REQUIRED_PLATFORM_PERMISSIONS_KEY } from '../metadata';
import { requireActor } from './guard-utils';

/**
 * Staff routes (Plan 01 §7.1): an active platform role, aal2 on every request, and every listed
 * platform permission. Non-staff get 403 STAFF_ONLY.
 */
@Injectable()
export class StaffGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const actor = requireActor(context);
    if (actor.platformRoles.length === 0) throw forbidden('STAFF_ONLY', 'This area is for HunchLabs staff.');
    if (actor.aal !== 'aal2') {
      throw unauthorized('MFA_REQUIRED', 'Verify with your authenticator app to continue.', { requiredAal: 'aal2' });
    }
    const required =
      this.reflector.getAllAndMerge<PlatformPermission[]>(REQUIRED_PLATFORM_PERMISSIONS_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];
    const missing = required.filter((permission) => !actor.platformPermissions.includes(permission));
    if (missing.length > 0) {
      throw forbidden('PERMISSION_DENIED', 'Your staff role does not allow this action.', { required: missing });
    }
    return true;
  }
}

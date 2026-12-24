import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Permission } from '@hunchlabs/auth';

import { forbidden } from '../../../common/errors/api.exception';
import { REQUIRED_PERMISSIONS_KEY } from '../metadata';
import { requestOf } from './guard-utils';

/** Runs after TenantContextGuard: every listed permission must be granted by the member's role. */
@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required =
      this.reflector.getAllAndMerge<Permission[]>(REQUIRED_PERMISSIONS_KEY, [context.getHandler(), context.getClass()]) ?? [];
    const tenant = requestOf(context).tenant;
    if (!tenant) throw new Error('PermissionGuard requires TenantContextGuard');
    const missing = required.filter((permission) => !tenant.permissions.includes(permission));
    if (missing.length > 0) {
      throw forbidden('PERMISSION_DENIED', 'Your role does not allow this action.', { required: missing, role: tenant.role });
    }
    return true;
  }
}

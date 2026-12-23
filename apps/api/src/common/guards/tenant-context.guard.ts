import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';

/**
 * Placeholder TenantContextGuard.
 * Production implementation verifies Supabase JWT and looks up active Membership
 * for X-Organisation-Id in PostgreSQL (never trusting client-supplied role/org claims).
 */
@Injectable()
export class TenantContextGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const authHeader = request.header('authorization');
    const orgId = request.header('x-organisation-id');

    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Authentication token required.');
    }

    if (!orgId) {
      throw new ForbiddenException('Active organisation context is required.');
    }

    return true;
  }
}

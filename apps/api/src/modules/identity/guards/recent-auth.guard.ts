import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { isRecentlyAuthenticated, nowEpochSeconds } from '@hunchlabs/auth';
import type { ApiEnv } from '@hunchlabs/config';

import { unauthorized } from '../../../common/errors/api.exception';
import { API_ENV } from '../../../config/api-config.module';
import { RECENT_AUTH_KEY, type RecentAuthMetadata } from '../metadata';
import { requireActor } from './guard-utils';

/** Buyer-sensitive actions: a primary sign-in within the window (401 REAUTH_REQUIRED). */
@Injectable()
export class RecentAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(API_ENV) private readonly env: Pick<ApiEnv, 'RECENT_AUTH_MAX_AGE_SEC'>,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const actor = requireActor(context);
    const metadata = this.reflector.getAllAndOverride<RecentAuthMetadata | undefined>(RECENT_AUTH_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const maxAgeSec = metadata?.maxAgeSec ?? this.env.RECENT_AUTH_MAX_AGE_SEC;
    if (!isRecentlyAuthenticated(actor, nowEpochSeconds(), maxAgeSec)) {
      throw unauthorized('REAUTH_REQUIRED', 'Sign in again to continue.', { maxAgeSec });
    }
    return true;
  }
}

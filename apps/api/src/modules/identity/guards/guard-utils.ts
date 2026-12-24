import type { ExecutionContext } from '@nestjs/common';
import type { AuthenticatedActor } from '@hunchlabs/auth';

import { unauthorized } from '../../../common/errors/api.exception';
import type { ApiRequest } from '../../../common/request';

export function requestOf(context: ExecutionContext): ApiRequest {
  return context.switchToHttp().getRequest<ApiRequest>();
}

/** Route guards run after the global AuthGuard; a missing actor means a @Public route misuse. */
export function requireActor(context: ExecutionContext): AuthenticatedActor {
  const actor = requestOf(context).actor;
  if (!actor) throw unauthorized('AUTH_REQUIRED', 'Sign in to continue.');
  return actor;
}

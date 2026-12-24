import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';

import { unauthorized } from '../../../common/errors/api.exception';
import { requireActor } from './guard-utils';

/** Requires an aal2 session (401 MFA_REQUIRED). */
@Injectable()
export class MfaGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    if (requireActor(context).aal !== 'aal2') {
      throw unauthorized('MFA_REQUIRED', 'Verify with your authenticator app to continue.', { requiredAal: 'aal2' });
    }
    return true;
  }
}

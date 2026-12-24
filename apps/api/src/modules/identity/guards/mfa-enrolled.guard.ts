import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';

import { forbidden } from '../../../common/errors/api.exception';
import { requireActor } from './guard-utils';

/** Requires a verified TOTP factor on the account (403 MFA_ENROLMENT_REQUIRED). */
@Injectable()
export class MfaEnrolledGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    if (!requireActor(context).mfaEnrolled) {
      throw forbidden('MFA_ENROLMENT_REQUIRED', 'Set up an authenticator app to continue.');
    }
    return true;
  }
}

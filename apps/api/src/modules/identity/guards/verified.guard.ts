import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { forbidden } from '../../../common/errors/api.exception';
import { REQUIRED_VERIFIED_KEY, type VerifiedContact } from '../metadata';
import { requireActor } from './guard-utils';

/** `@RequireVerified('phone')`: 403 PHONE_VERIFICATION_REQUIRED / EMAIL_VERIFICATION_REQUIRED. */
@Injectable()
export class VerifiedGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const actor = requireActor(context);
    const required =
      this.reflector.getAllAndMerge<VerifiedContact[]>(REQUIRED_VERIFIED_KEY, [context.getHandler(), context.getClass()]) ?? [];
    if (required.includes('phone') && !actor.phoneVerified) {
      throw forbidden('PHONE_VERIFICATION_REQUIRED', 'Verify your mobile number to continue.');
    }
    if (required.includes('email') && !actor.emailVerified) {
      throw forbidden('EMAIL_VERIFICATION_REQUIRED', 'Verify your email address to continue.');
    }
    return true;
  }
}

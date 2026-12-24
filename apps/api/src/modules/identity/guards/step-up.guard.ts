import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { isStepUpSatisfied, nowEpochSeconds } from '@hunchlabs/auth';
import type { ApiEnv } from '@hunchlabs/config';
import type { StepUpRequiredDetails } from '@hunchlabs/contracts';

import { unauthorized } from '../../../common/errors/api.exception';
import { API_ENV } from '../../../config/api-config.module';
import { STEP_UP_KEY, type StepUpMetadata } from '../metadata';
import { requireActor } from './guard-utils';

/** ⬆ actions: aal2 with a TOTP verification inside the step-up window (401 STEP_UP_REQUIRED). */
@Injectable()
export class StepUpGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(API_ENV) private readonly env: Pick<ApiEnv, 'STEP_UP_MAX_AGE_SEC'>,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const actor = requireActor(context);
    const metadata = this.reflector.getAllAndOverride<StepUpMetadata | undefined>(STEP_UP_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const maxAgeSec = metadata?.maxAgeSec ?? this.env.STEP_UP_MAX_AGE_SEC;
    if (!isStepUpSatisfied(actor, nowEpochSeconds(), maxAgeSec)) {
      const details: StepUpRequiredDetails = { requiredAal: 'aal2', maxAgeSec };
      throw unauthorized('STEP_UP_REQUIRED', 'Confirm with your authenticator app to continue.', {
        ...details,
        ...(metadata?.action ? { action: metadata.action } : {}),
      });
    }
    return true;
  }
}

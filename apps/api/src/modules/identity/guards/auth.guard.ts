import { type CanActivate, type ExecutionContext, Inject, Injectable, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { forbidden, unauthorized } from '../../../common/errors/api.exception';
import { SUPABASE_JWT_VERIFIER } from '../identity.tokens';
import { type SupabaseJwtVerifier, TokenVerificationError } from '../jwt/supabase-jwt.verifier';
import { ALLOW_WITHOUT_CONSENT_KEY, IS_PUBLIC_KEY } from '../metadata';
import { ActorService } from '../services/actor.service';
import { requestOf } from './guard-utils';

const BEARER = /^Bearer ([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]*)$/;

/**
 * Global guard (Plan 01 §6.3): every route needs a valid Supabase access token unless marked
 * `@Public()`. Attaches `request.actor`. Provisioned + consented users only, except routes
 * marked `@AllowWithoutConsent()` (the `/v1/me` family).
 */
@Injectable()
export class AuthGuard implements CanActivate {
  private readonly logger = new Logger('AuthGuard');

  constructor(
    private readonly reflector: Reflector,
    @Inject(SUPABASE_JWT_VERIFIER) private readonly verifier: SupabaseJwtVerifier,
    private readonly actors: ActorService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;

    const request = requestOf(context);
    const header = request.header('authorization');
    const match = header ? BEARER.exec(header.trim()) : null;
    if (!match?.[1]) throw unauthorized('AUTH_REQUIRED', 'Sign in to continue.');

    let token;
    try {
      token = await this.verifier.verify(match[1]);
    } catch (error) {
      if (error instanceof TokenVerificationError) {
        if (error.reason === 'KEYS_UNAVAILABLE') this.logger.warn(`JWKS unavailable: ${error.message}`);
        throw unauthorized('AUTH_REQUIRED', 'Your session is invalid or has expired. Sign in again.', { reason: error.reason });
      }
      throw error;
    }

    const actor = await this.actors.resolve(token);
    request.accessToken = token;
    request.actor = actor;

    if (this.reflector.getAllAndOverride<boolean>(ALLOW_WITHOUT_CONSENT_KEY, targets)) return true;
    if (!actor.provisioned) {
      throw forbidden('ACCOUNT_NOT_PROVISIONED', 'Finish creating your account first.', { next: 'POST /v1/me/bootstrap' });
    }
    if (actor.needsConsent) {
      throw forbidden('CONSENT_REQUIRED', 'Accept the current Terms and Privacy notice to continue.', { next: 'GET /v1/me' });
    }
    return true;
  }
}

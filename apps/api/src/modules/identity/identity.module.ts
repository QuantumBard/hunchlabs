import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ErasureBlockerRegistry } from '@hunchlabs/application';
import { type ApiEnv, resolveSupabaseAuthConfig } from '@hunchlabs/config';

import { API_ENV } from '../../config/api-config.module';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { type AuthFactsSource, createAuthFactsSource } from './auth-facts/auth-facts';
import { AccountController } from './account/account.controller';
import { AccountService } from './account/account.service';
import { MeController } from './controllers/me.controller';
import { AuthGuard } from './guards/auth.guard';
import { MfaEnrolledGuard } from './guards/mfa-enrolled.guard';
import { MfaGuard } from './guards/mfa.guard';
import { PermissionGuard } from './guards/permission.guard';
import { RecentAuthGuard } from './guards/recent-auth.guard';
import { StaffGuard } from './guards/staff.guard';
import { StepUpGuard } from './guards/step-up.guard';
import { TenantContextGuard } from './guards/tenant-context.guard';
import { VerifiedGuard } from './guards/verified.guard';
import {
  AUTH_SNAPSHOT_READER,
  ERASURE_BLOCKER_REGISTRY,
  SUPABASE_JWT_VERIFIER,
  USER_RISK_PROFILE_READER,
} from './identity.tokens';
import { SupabaseJwtVerifier, verifierOptionsFromConfig } from './jwt/supabase-jwt.verifier';
import { ActorService } from './services/actor.service';
import { ConsentService } from './services/consent.service';
import { MeService } from './services/me.service';
import { MembershipService } from './services/membership.service';
import { PrismaUserRiskProfileReader } from './services/user-risk-profile.reader';
import { AuthHooksController, DevSmsController } from './sms/auth-hooks.controller';
import { SmsHookService } from './sms/sms-hook.service';
import { SMS_PROVIDERS } from './sms/sms.providers';
import { InvitationTokens } from './team/invitation-token';
import { InvitationsService } from './team/invitations.service';
import { MembersService } from './team/members.service';
import { InvitationsController, TeamController } from './team/team.controller';

const ROUTE_GUARDS = [
  TenantContextGuard,
  PermissionGuard,
  StaffGuard,
  MfaGuard,
  MfaEnrolledGuard,
  StepUpGuard,
  RecentAuthGuard,
  VerifiedGuard,
];

/**
 * Identity, sessions and authorization (Plan 01). Global: other modules inject
 * `MembershipService`, `ConsentService`, `USER_RISK_PROFILE_READER`, `ERASURE_BLOCKER_REGISTRY`
 * and use the decorators from `modules/identity` without importing this module.
 */
@Global()
@Module({
  controllers: [MeController, AccountController, TeamController, InvitationsController, AuthHooksController, DevSmsController],
  providers: [
    {
      provide: SUPABASE_JWT_VERIFIER,
      inject: [API_ENV],
      useFactory: (env: ApiEnv) => new SupabaseJwtVerifier(verifierOptionsFromConfig(resolveSupabaseAuthConfig(env))),
    },
    {
      provide: AUTH_SNAPSHOT_READER,
      inject: [API_ENV, PrismaService],
      useFactory: (env: ApiEnv, prisma: PrismaService): AuthFactsSource => createAuthFactsSource(env, prisma),
    },
    // One registry per application instance (tests boot several apps in one process).
    { provide: ERASURE_BLOCKER_REGISTRY, useFactory: () => new ErasureBlockerRegistry() },
    { provide: USER_RISK_PROFILE_READER, useClass: PrismaUserRiskProfileReader },
    ActorService,
    ConsentService,
    MeService,
    MembershipService,
    ...SMS_PROVIDERS,
    SmsHookService,
    InvitationTokens,
    InvitationsService,
    MembersService,
    AccountService,
    ...ROUTE_GUARDS,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [
    SUPABASE_JWT_VERIFIER,
    AUTH_SNAPSHOT_READER,
    ERASURE_BLOCKER_REGISTRY,
    USER_RISK_PROFILE_READER,
    ActorService,
    ConsentService,
    MembershipService,
    ...ROUTE_GUARDS,
  ],
})
export class IdentityModule {}

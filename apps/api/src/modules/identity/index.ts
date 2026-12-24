/** Public surface of the IdentityModule for other API modules. */
export * from './decorators';
export * from './identity.tokens';
export { IdentityModule } from './identity.module';
export { MembershipService, type AddOwnerOptions } from './services/membership.service';
export { ConsentService } from './services/consent.service';
export type { AuthFactsSource } from './auth-facts/auth-facts';
export type { VerifiedAccessToken } from './jwt/supabase-jwt.verifier';

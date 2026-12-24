/** DI tokens for the growth module's swappable adapters. */
export const TURNSTILE_VERIFIER = Symbol('TURNSTILE_VERIFIER');
export const GROWTH_RATE_LIMITER = Symbol('GROWTH_RATE_LIMITER');
/** `() => Date`, overridable in tests. */
export const GROWTH_CLOCK = Symbol('GROWTH_CLOCK');

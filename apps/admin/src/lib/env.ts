import { type AppEnv, isHostedEnvironment, type NodeEnv } from '@hunchlabs/config';

/**
 * Server-side admin console configuration. The browser only ever sees `NEXT_PUBLIC_*` values
 * (`public-env.ts`); the admin app never holds the Supabase secret key (Plan 01 §7.3).
 */

type EnvSource = Readonly<Record<string, string | undefined>>;

const APP_ENVS: readonly AppEnv[] = ['local', 'ci', 'preview', 'staging', 'production'];
const NODE_ENVS: readonly NodeEnv[] = ['development', 'test', 'staging', 'production'];

export function parseStaffDomains(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((domain) => domain.trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean);
}

/**
 * App Hosting sets `NEXT_PUBLIC_APP_ENV` (staging/production) and `next build` runs with
 * NODE_ENV=production; an unknown NODE_ENV counts as production, so this fails safe.
 */
export function adminRuntimeEnv(source: EnvSource = process.env): { NODE_ENV: NodeEnv; APP_ENV?: AppEnv } {
  const appEnv = source.APP_ENV ?? source.NEXT_PUBLIC_APP_ENV;
  const nodeEnv = NODE_ENVS.find((value) => value === source.NODE_ENV) ?? 'production';
  const known = APP_ENVS.find((value) => value === appEnv);
  return known ? { NODE_ENV: nodeEnv, APP_ENV: known } : { NODE_ENV: nodeEnv };
}

export function isHostedAdmin(source: EnvSource = process.env): boolean {
  return isHostedEnvironment(adminRuntimeEnv(source));
}

/**
 * E-mail OTP sign-in for the local Supabase stack, where Google is off. Server-side only:
 * refused in every hosted environment whatever the flag says (`ADMIN_DEV_EMAIL_SIGNIN=true`
 * is a server variable, never `NEXT_PUBLIC_*`). The OTP is real Supabase Auth, verified by
 * the API like any other session; TOTP enrolment and aal2 still apply.
 */
export function devEmailSignInAllowed(source: EnvSource = process.env): boolean {
  return !isHostedAdmin(source) && source.ADMIN_DEV_EMAIL_SIGNIN === 'true';
}

/** `amr` methods accepted as the primary sign-in of a staff session (Google OAuth = `oauth`). */
export function allowedStaffSignInMethods(source: EnvSource = process.env): readonly string[] {
  return devEmailSignInAllowed(source) ? ['oauth', 'otp', 'magiclink', 'email/signup'] : ['oauth'];
}

/** Server-only values. */
export function serverEnv(source: EnvSource = process.env) {
  const staffDomains = parseStaffDomains(source.STAFF_EMAIL_DOMAINS);
  return {
    staffDomains,
    /** Google `hd` hint; the server-side domain check is the control. */
    workspaceDomain: staffDomains[0] ?? null,
    /** Server components call the API directly (Cloud Run URL) when set. */
    apiBaseUrl: (source.API_INTERNAL_BASE_URL ?? source.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000').replace(/\/+$/, ''),
    adminBaseUrl: source.ADMIN_BASE_URL?.replace(/\/+$/, '') ?? null,
    staffSessionMaxAgeSec: positiveInt(source.STAFF_SESSION_MAX_AGE_SEC, 12 * 60 * 60),
    staffSessionIdleSec: positiveInt(source.STAFF_SESSION_IDLE_SEC, 60 * 60),
    secureCookies: isHostedAdmin(source),
  };
}

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

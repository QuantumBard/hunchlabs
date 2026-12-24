import { z } from 'zod';

/**
 * Environment schemas for every deployable (Plan 01 §10.6). Validation runs at process start;
 * empty strings are treated as unset so `.env.example`-style blank lines do not trip `.url()`.
 *
 * Secrets are server-only. Nothing in `webEnvSchema`/`adminEnvSchema` except `NEXT_PUBLIC_*`
 * reaches the browser.
 */

const PRODUCTION_LIKE = new Set(['staging', 'production']);

const csv = z
  .string()
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
  );

const booleanFlag = z
  .enum(['true', 'false', '1', '0', 'yes', 'no'])
  .transform((value) => value === 'true' || value === '1' || value === 'yes');

const positiveInt = (fallback: number) => z.coerce.number().int().positive().default(fallback);
const bps = (fallback: number) => z.coerce.number().int().min(0).max(10_000).default(fallback);
const minor = (fallback: bigint) => z.coerce.bigint().refine((value) => value >= 0n, 'must be ≥ 0').default(fallback);

/** JWT algorithms the API may accept. Symmetric (HS*) and `none` are never allowed (Plan 01 §6.2). */
export const ALLOWED_JWT_ALGORITHMS = ['ES256', 'RS256', 'EdDSA'] as const;
export type AllowedJwtAlgorithm = (typeof ALLOWED_JWT_ALGORITHMS)[number];

/** Legal document versions users accept at sign-up; overridable per env. */
export const DEFAULT_LEGAL_DOCUMENT_VERSIONS = {
  termsOfService: 'tos-2026-12',
  privacyNotice: 'privacy-2026-12',
} as const;

export const nodeEnvSchema = z.enum(['development', 'test', 'staging', 'production']).default('development');
export type NodeEnv = z.infer<typeof nodeEnvSchema>;

/**
 * Deployment environment, independent of NODE_ENV (images always run NODE_ENV=production;
 * Cloud Run sets APP_ENV=staging|production, CI sets ci, local tooling local).
 */
export const appEnvSchema = z.enum(['local', 'ci', 'preview', 'staging', 'production']);
export type AppEnv = z.infer<typeof appEnvSchema>;

export const baseEnvSchema = z.object({
  NODE_ENV: nodeEnvSchema,
  /** Unset means "decide from NODE_ENV" (see `isHostedEnvironment`). */
  APP_ENV: appEnvSchema.optional(),
  /** Commit deployed (set by the deploy script); surfaced in /v1/health. */
  GIT_SHA: z.string().min(1).optional(),
  APP_BASE_URL: z.string().url().default('http://localhost:3000'),
  ADMIN_BASE_URL: z.string().url().default('http://localhost:3001'),
  API_BASE_URL: z.string().url().default('http://localhost:4000'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
});

/** Commerce policy numbers (Plan 02 §3.6, §6.4–6.6; founder decisions D-3, D-4, D-7). */
export const commercePolicyEnvSchema = z.object({
  PLATFORM_COMMISSION_BPS: bps(600),
  GST_ON_PLATFORM_FEE_BPS: bps(1800),
  TCS_RATE_BPS: bps(50),
  TDS_RATE_BPS: bps(10),
  SELLER_CAP_NEW_MINOR: minor(15_000_000n),
  SELLER_CAP_ESTABLISHED_MINOR: minor(50_000_000n),
  SELLER_CAP_TRUSTED_MINOR: minor(150_000_000n),
  SELLER_MAX_LIVE_BATCHES_NEW: positiveInt(1),
  SELLER_MAX_LIVE_BATCHES_ESTABLISHED: positiveInt(3),
  SELLER_MAX_LIVE_BATCHES_TRUSTED: positiveInt(5),
  RELEASE_MAX_ADVANCE_BPS_NEW: bps(3000),
  RELEASE_MAX_ADVANCE_BPS_ESTABLISHED: bps(5000),
  RELEASE_MAX_ADVANCE_BPS_TRUSTED: bps(7000),
  RELEASE_HOLDBACK_BPS: bps(1000),
  BUYER_PROTECTION_CAP_MINOR: minor(500_000n),
  ADVANCE_BATCH_MAX_PREORDER_MINOR: minor(1_000_000n),
  PAYMENT_GRACE_MINUTES: positiveInt(30),
  RESERVATION_TTL_MINUTES: positiveInt(15),
  PAYOUT_ACCOUNT_COOLING_OFF_HOURS: positiveInt(72),
  /** Holding bound (D-8, P-5): planned ceiling and hard ceiling from first payment, in days. */
  HOLDING_PLANNED_MAX_DAYS: positiveInt(90),
  HOLDING_HARD_MAX_DAYS: positiveInt(120),
  /** Buyer Protection reserve contribution on Tranche-A batches (D-5): 0.5 % of filled GMV. */
  BUYER_PROTECTION_RESERVE_BPS: bps(50),
  REFUND_MAX_ATTEMPTS: positiveInt(3),
  REFUND_RETRY_WINDOW_HOURS: positiveInt(24),
  /** Tranche A spend proof due within this many business days, else Tranche B freezes (D-4). */
  SPEND_PROOF_BUSINESS_DAYS: positiveInt(5),
  /** Delay policy (D-8): a first delay up to this long defaults to CONTINUE with an opt-out window. */
  DELAY_FIRST_MAX_DAYS: positiveInt(21),
  DELAY_RESPONSE_DAYS: positiveInt(7),
  /** Shipment treated as delivered this many days after dispatch without a delivery event. */
  DEEMED_DELIVERY_DAYS: positiveInt(10),
  /** Grievance SLAs (CP E-Com Rules): acknowledge within 48 h, resolve within 30 days. */
  GRIEVANCE_ACK_HOURS: positiveInt(48),
  GRIEVANCE_RESOLVE_DAYS: positiveInt(30),
  /** Reconciliation: put a batch on risk hold above this ledger-vs-provider difference or count. */
  RECON_RISK_HOLD_DIFF_MINOR: minor(1_000_000n),
  RECON_RISK_HOLD_PREORDERS: positiveInt(10),
});
export type CommercePolicyEnv = z.infer<typeof commercePolicyEnvSchema>;

export const apiEnvObjectSchema = baseEnvSchema.merge(commercePolicyEnvSchema).extend({
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1),
  DIRECT_URL: z.string().min(1).optional(),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  /** Prefix for BullMQ queues and rate-limit keys (tests use a per-suite prefix). */
  REDIS_KEY_PREFIX: z.string().min(1).default('hl'),

  // Crypto (server-only)
  ENCRYPTION_KEY: z.string().min(32, 'ENCRYPTION_KEY must be at least 32 characters'),
  /**
   * Salt for HMAC of contacts/IPs/user agents in consent evidence, risk and suppression.
   * Optional: when unset the API derives a separate key from ENCRYPTION_KEY (HKDF).
   */
  PII_HASH_SECRET: z.string().min(16).optional(),

  // HTTP
  /** Exact browser origins; defaults to APP_BASE_URL + ADMIN_BASE_URL. Credentials are never allowed. */
  ALLOWED_ORIGINS: csv.optional(),

  // Supabase Auth (Plan 01 §6.2)
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_JWKS_URL: z.string().url().optional(),
  SUPABASE_JWT_ISSUER: z.string().min(1).optional(),
  SUPABASE_JWT_AUDIENCE: z.string().min(1).default('authenticated'),
  SUPABASE_JWT_ALGORITHMS: csv
    .pipe(z.array(z.enum(ALLOWED_JWT_ALGORITHMS)).min(1))
    .default('ES256'),
  /** Server-only Supabase secret key (admin API: MFA factor reset, user deletion). */
  SUPABASE_SECRET_KEY: z.string().min(1).optional(),
  /**
   * Where the AuthGuard reads auth facts beyond the JWT (verified contacts, MFA factors, session
   * liveness):
   * - `supabase_db`: `identity_private.*` functions (hosted envs; app and auth share one database).
   * - `supabase_api`: the Auth admin API with SUPABASE_SECRET_KEY (local Supabase stack, whose auth
   *   schema is not in the app database). No session-liveness check, so not allowed in hosted envs.
   * - `jwt_claims`: trust the verified token only (dev tokens and tests).
   */
  AUTH_SNAPSHOT_SOURCE: z.enum(['supabase_db', 'supabase_api', 'jwt_claims']).optional(),
  /** Local dev/test only: verify tokens against this JWKS file instead of Supabase. */
  AUTH_DEV_JWKS_FILE: z.string().min(1).optional(),
  STAFF_EMAIL_DOMAINS: csv.default(''),
  STEP_UP_MAX_AGE_SEC: positiveInt(300),
  RECENT_AUTH_MAX_AGE_SEC: positiveInt(600),
  /** Staff console session limits (Plan 01 §7.3, §4.4): absolute lifetime and idle timeout. */
  STAFF_SESSION_MAX_AGE_SEC: positiveInt(43_200),
  STAFF_SESSION_IDLE_SEC: positiveInt(3_600),
  SESSION_CACHE_TTL_SEC: positiveInt(60),
  CURRENT_TERMS_VERSION: z.string().min(1).default(DEFAULT_LEGAL_DOCUMENT_VERSIONS.termsOfService),
  CURRENT_PRIVACY_VERSION: z.string().min(1).default(DEFAULT_LEGAL_DOCUMENT_VERSIONS.privacyNotice),

  // Abuse controls (Plan 01 §3.5, §15.7)
  TURNSTILE_SECRET_KEY: z.string().min(1).optional(),
  SEND_SMS_HOOK_SECRET: z.string().min(1).optional(),
  /** OTP SMS caps (Plan 01 §3.4–3.5): per phone per hour/day, and a platform-wide daily breaker. */
  SMS_OTP_PER_PHONE_HOURLY_CAP: positiveInt(5),
  SMS_OTP_PER_PHONE_DAILY_CAP: positiveInt(10),
  SMS_OTP_DAILY_BUDGET: positiveInt(2000),
  SMS_PROVIDER_TIMEOUT_MS: positiveInt(3000),
  /** Team invitations (Plan 01 §5.3). */
  INVITATION_TTL_DAYS: positiveInt(7),
  INVITATIONS_PER_ORG_PER_DAY: positiveInt(50),

  // Providers — all default to local mocks
  SMS_PROVIDER: z.enum(['mock', 'msg91']).default('mock'),
  MSG91_AUTH_KEY: z.string().min(1).optional(),
  MSG91_OTP_TEMPLATE_ID: z.string().min(1).optional(),
  MSG91_DLT_TEMPLATE_ID: z.string().min(1).optional(),
  MSG91_SENDER_ID: z.string().min(1).optional(),
  PAYMENT_PROVIDER: z.enum(['mock', 'razorpay', 'payu', 'cashfree']).default('mock'),
  PAYMENT_PROVIDER_KEY_ID: z.string().min(1).optional(),
  PAYMENT_PROVIDER_KEY_SECRET: z.string().min(1).optional(),
  PAYMENT_WEBHOOK_SECRET: z.string().min(1).optional(),
  KYC_PROVIDER: z.enum(['mock', 'setu', 'cashfree']).default('mock'),
  KYC_PROVIDER_API_KEY: z.string().min(1).optional(),
  KYC_WEBHOOK_SECRET: z.string().min(1).optional(),
  LOGISTICS_PROVIDER: z.enum(['manual', 'shiprocket']).default('manual'),
  LOGISTICS_API_KEY: z.string().min(1).optional(),
  LOGISTICS_WEBHOOK_SECRET: z.string().min(1).optional(),

  // Storage: public catalogue media on R2; private documents on Supabase Storage (Plan 02 §4.6)
  R2_ENDPOINT: z.string().url().optional(),
  R2_ACCESS_KEY_ID: z.string().min(1).optional(),
  R2_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  R2_PUBLIC_BUCKET: z.string().min(1).optional(),
  R2_PUBLIC_BASE_URL: z.string().url().optional(),
  SUPABASE_STORAGE_PRIVATE_BUCKET: z.string().min(1).default('private-documents'),

  // Email
  EMAIL_PROVIDER: z.enum(['mailpit', 'resend', 'mock']).default('mailpit'),
  RESEND_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z.string().min(3).default('HunchLabs <no-reply@hunchlabs.example>'),
  SMTP_HOST: z.string().min(1).default('localhost'),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),

  // Analytics / observability
  POSTHOG_API_KEY: z.string().min(1).optional(),
  POSTHOG_HOST: z.string().url().optional(),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().optional(),
  ERROR_REPORTING_DSN: z.string().optional(),
  SWAGGER_ENABLED: booleanFlag.optional(),
});

/** Cross-field rules: hosted environments must use real Supabase verification and real secrets. */
export const apiEnvSchema = apiEnvObjectSchema.superRefine((env, ctx) => {
  if (isHostedEnvironment(env)) {
    if (env.AUTH_DEV_JWKS_FILE) {
      ctx.addIssue({ code: 'custom', path: ['AUTH_DEV_JWKS_FILE'], message: 'not allowed in staging/production' });
    }
    if (!env.SUPABASE_URL && !(env.SUPABASE_JWKS_URL && env.SUPABASE_JWT_ISSUER)) {
      ctx.addIssue({ code: 'custom', path: ['SUPABASE_URL'], message: 'required in staging/production' });
    }
    if (env.AUTH_SNAPSHOT_SOURCE === 'jwt_claims' || env.AUTH_SNAPSHOT_SOURCE === 'supabase_api') {
      ctx.addIssue({
        code: 'custom',
        path: ['AUTH_SNAPSHOT_SOURCE'],
        message: `${env.AUTH_SNAPSHOT_SOURCE} is not allowed in staging/production (use supabase_db)`,
      });
    }
    if (env.ALLOWED_ORIGINS === undefined) {
      ctx.addIssue({ code: 'custom', path: ['ALLOWED_ORIGINS'], message: 'required in staging/production' });
    }
    if (env.PAYMENT_PROVIDER !== 'mock' && !env.PAYMENT_WEBHOOK_SECRET) {
      ctx.addIssue({ code: 'custom', path: ['PAYMENT_WEBHOOK_SECRET'], message: 'required for a real payment provider' });
    }
  }
  if (env.AUTH_SNAPSHOT_SOURCE === 'supabase_api') {
    if (!env.SUPABASE_URL) {
      ctx.addIssue({ code: 'custom', path: ['SUPABASE_URL'], message: 'required when AUTH_SNAPSHOT_SOURCE=supabase_api' });
    }
    if (!env.SUPABASE_SECRET_KEY) {
      ctx.addIssue({ code: 'custom', path: ['SUPABASE_SECRET_KEY'], message: 'required when AUTH_SNAPSHOT_SOURCE=supabase_api' });
    }
  }
  if (!env.AUTH_DEV_JWKS_FILE && !env.SUPABASE_URL && !env.SUPABASE_JWKS_URL) {
    ctx.addIssue({
      code: 'custom',
      path: ['SUPABASE_URL'],
      message: 'set SUPABASE_URL (or SUPABASE_JWKS_URL + SUPABASE_JWT_ISSUER), or AUTH_DEV_JWKS_FILE for local dev',
    });
  }
});

export type ApiEnv = z.infer<typeof apiEnvSchema>;

export const workerEnvSchema = baseEnvSchema.merge(commercePolicyEnvSchema).extend({
  DATABASE_URL: z.string().min(1),
  DIRECT_URL: z.string().min(1).optional(),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  REDIS_KEY_PREFIX: z.string().min(1).default('hl'),
  OUTBOX_POLL_INTERVAL_MS: positiveInt(1000),
  OUTBOX_BATCH_SIZE: positiveInt(100),
  /** Periodic sweeps (close evaluation, refunds, holding watchdog, SLA timers). */
  WORKER_SWEEP_INTERVAL_MS: positiveInt(60_000),
  /** Same key as the API: decrypts payment event payloads and derives invitation-link tokens. */
  ENCRYPTION_KEY: z.string().min(32, 'ENCRYPTION_KEY must be at least 32 characters'),
  PAYMENT_PROVIDER: z.enum(['mock', 'razorpay', 'payu', 'cashfree']).default('mock'),
  PAYMENT_PROVIDER_KEY_ID: z.string().min(1).optional(),
  PAYMENT_PROVIDER_KEY_SECRET: z.string().min(1).optional(),
  PAYMENT_WEBHOOK_SECRET: z.string().min(1).optional(),
  MSG91_SENDER_ID: z.string().min(1).optional(),
  MSG91_DLT_TEMPLATE_ID: z.string().min(1).optional(),
  EMAIL_PROVIDER: z.enum(['mailpit', 'resend', 'mock']).default('mailpit'),
  RESEND_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z.string().min(3).default('HunchLabs <no-reply@hunchlabs.example>'),
  SMTP_HOST: z.string().min(1).default('localhost'),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMS_PROVIDER: z.enum(['mock', 'msg91']).default('mock'),
  MSG91_AUTH_KEY: z.string().min(1).optional(),
  POSTHOG_API_KEY: z.string().min(1).optional(),
  POSTHOG_HOST: z.string().url().optional(),
});
export type WorkerEnv = z.infer<typeof workerEnvSchema>;

/** Browser-exposed configuration (only `NEXT_PUBLIC_*`) plus server-side Next.js values. */
export const webEnvSchema = z.object({
  NODE_ENV: nodeEnvSchema,
  NEXT_PUBLIC_APP_BASE_URL: z.string().url().default('http://localhost:3000'),
  NEXT_PUBLIC_API_BASE_URL: z.string().url().default('http://localhost:4000'),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional(),
  /** Supabase publishable key (`sb_publishable_…`); safe for the browser. */
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1).optional(),
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().min(1).optional(),
  NEXT_PUBLIC_POSTHOG_KEY: z.string().min(1).optional(),
  NEXT_PUBLIC_POSTHOG_HOST: z.string().url().optional(),
  /** Server-to-server API URL (Cloud Run) used by server components. */
  API_INTERNAL_BASE_URL: z.string().url().optional(),
});
export type WebEnv = z.infer<typeof webEnvSchema>;

export const adminEnvSchema = webEnvSchema.extend({
  NEXT_PUBLIC_ADMIN_BASE_URL: z.string().url().default('http://localhost:3001'),
  STAFF_EMAIL_DOMAINS: csv.default(''),
});
export type AdminEnv = z.infer<typeof adminEnvSchema>;

function readRuntimeEnv(): Record<string, string | undefined> {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env ?? {};
}

/** Drops empty strings so blank `.env` entries behave as unset. */
export function compactEnv(source: Record<string, string | undefined>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined && value.trim() !== '') result[key] = value;
  }
  return result;
}

export function validateEnv<T extends z.ZodTypeAny>(
  schema: T,
  source: Record<string, string | undefined> = readRuntimeEnv(),
): z.infer<T> {
  const parsed = schema.safeParse(compactEnv(source));
  if (!parsed.success) {
    const formatted = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return parsed.data;
}

export function isProductionLike(nodeEnv: NodeEnv): boolean {
  return PRODUCTION_LIKE.has(nodeEnv);
}

const HOSTED_APP_ENVS: ReadonlySet<AppEnv> = new Set(['preview', 'staging', 'production']);

/**
 * Hosted (Cloud Run / App Hosting) environments get the strict rules: real Supabase JWKS, no
 * dev shortcuts. APP_ENV preview/staging/production → hosted; local/ci → not hosted (images run
 * NODE_ENV=production in local Docker and CI too); unset → NODE_ENV staging/production.
 */
export function isHostedEnvironment(env: { NODE_ENV: NodeEnv; APP_ENV?: AppEnv | undefined }): boolean {
  if (env.APP_ENV && HOSTED_APP_ENVS.has(env.APP_ENV)) return true;
  if (env.APP_ENV === 'local' || env.APP_ENV === 'ci') return false;
  // APP_ENV unset: fail safe on NODE_ENV.
  return PRODUCTION_LIKE.has(env.NODE_ENV);
}

export type AuthSnapshotSource = NonNullable<ApiEnv['AUTH_SNAPSHOT_SOURCE']>;

/** `supabase_db` in hosted environments, `jwt_claims` (trust the verified token) elsewhere, unless set. */
export function resolveAuthSnapshotSource(env: Pick<ApiEnv, 'AUTH_SNAPSHOT_SOURCE' | 'NODE_ENV' | 'APP_ENV'>): AuthSnapshotSource {
  return env.AUTH_SNAPSHOT_SOURCE ?? (isHostedEnvironment(env) ? 'supabase_db' : 'jwt_claims');
}

/** Supabase JWT verification settings derived from the env (Plan 01 §6.2). */
export interface SupabaseAuthConfig {
  jwksUrl: string | null;
  issuer: string | null;
  audience: string;
  algorithms: readonly AllowedJwtAlgorithm[];
  devJwksFile: string | null;
}

export function resolveSupabaseAuthConfig(env: ApiEnv): SupabaseAuthConfig {
  const base = env.SUPABASE_URL?.replace(/\/+$/, '');
  return {
    jwksUrl: env.SUPABASE_JWKS_URL ?? (base ? `${base}/auth/v1/.well-known/jwks.json` : null),
    issuer: env.SUPABASE_JWT_ISSUER ?? (base ? `${base}/auth/v1` : null),
    audience: env.SUPABASE_JWT_AUDIENCE,
    algorithms: env.SUPABASE_JWT_ALGORITHMS,
    devJwksFile: env.AUTH_DEV_JWKS_FILE ?? null,
  };
}

/** Exact CORS origins (Plan 01 §18 C1-9): web + admin unless overridden. */
export function resolveAllowedOrigins(env: Pick<ApiEnv, 'ALLOWED_ORIGINS' | 'APP_BASE_URL' | 'ADMIN_BASE_URL'>): string[] {
  const origins = env.ALLOWED_ORIGINS ?? [env.APP_BASE_URL, env.ADMIN_BASE_URL];
  return [...new Set(origins.map((origin) => new URL(origin).origin))];
}

/**
 * PII hash key material: PII_HASH_SECRET when set, otherwise `null` and the caller derives a
 * dedicated key from ENCRYPTION_KEY with HKDF (`info = "hunchlabs/pii-hash/v1"`).
 */
export function resolvePiiHashSecret(env: Pick<ApiEnv, 'PII_HASH_SECRET'>): string | null {
  return env.PII_HASH_SECRET ?? null;
}

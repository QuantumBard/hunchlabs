/**
 * Mint a local access token for the API (development only).
 *
 *   pnpm --filter @hunchlabs/api dev:token -- --user buyer1
 *   pnpm --filter @hunchlabs/api dev:token -- --user staff --aal2
 *   pnpm --filter @hunchlabs/api dev:token -- --sub <uuid> --phone +919812345678
 *
 * Keys live in apps/api/.dev-auth/ (git-ignored) and are created on first use. Run the API with
 *   AUTH_DEV_JWKS_FILE=.dev-auth/jwks.json pnpm --filter @hunchlabs/api dev
 * so tokens are verified locally and no remote JWKS is ever fetched.
 */
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { loadOrCreateDevKeys, mintDevToken } from './dev-auth';

/** Users created by `pnpm db:seed` (packages/database/prisma/seed.ts SEED_IDS). */
const SEED_USERS = {
  staff: { sub: '00000000-0000-4000-8000-000000000001', email: 'admin@hunchlabs.example', phone: '+919800000001' },
  seller: { sub: '00000000-0000-4000-8000-000000000002', email: 'asha@korafoods.example', phone: '+919800000002' },
  buyer1: { sub: '00000000-0000-4000-8000-000000000003', email: 'ravi.buyer@example.com', phone: '+919800000003' },
  buyer2: { sub: '00000000-0000-4000-8000-000000000004', email: 'meera.buyer@example.com', phone: '+919800000004' },
} as const;

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      user: { type: 'string' },
      sub: { type: 'string' },
      email: { type: 'string' },
      phone: { type: 'string' },
      aal2: { type: 'boolean', default: false },
      'mfa-enrolled': { type: 'boolean', default: false },
      unverified: { type: 'boolean', default: false },
      ttl: { type: 'string', default: '3600' },
      'keys-dir': { type: 'string', default: resolve(__dirname, '..', '.dev-auth') },
    },
    allowPositionals: true,
  });

  const seed = values.user ? SEED_USERS[values.user as keyof typeof SEED_USERS] : undefined;
  if (values.user && !seed) throw new Error(`Unknown --user ${values.user}; use one of ${Object.keys(SEED_USERS).join(', ')}`);
  const sub = values.sub ?? seed?.sub;
  if (!sub) throw new Error('Pass --user <staff|seller|buyer1|buyer2> or --sub <uuid>');

  const keys = await loadOrCreateDevKeys(values['keys-dir']);
  const email = values.email ?? seed?.email ?? null;
  const phone = values.phone ?? seed?.phone ?? null;
  const token = await mintDevToken(keys.privateJwk, {
    sub,
    email,
    phone,
    emailVerified: !values.unverified && Boolean(email),
    phoneVerified: !values.unverified && Boolean(phone),
    aal: values.aal2 ? 'aal2' : 'aal1',
    mfaEnrolled: values.aal2 || values['mfa-enrolled'],
    ttlSec: Number(values.ttl),
  });

  process.stderr.write(`JWKS: ${keys.jwksFile}\n`);
  process.stdout.write(`${token}\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});

import type { UserRiskProfileReader } from '@hunchlabs/application';

import type { MoneyConfig } from './config.js';
import { FieldDecryptor, FingerprintHasher, PayloadCipher, SignedTokenIssuer } from './crypto.js';
import type { MoneyDb } from './db.js';
import type { NotificationPort } from './notifications/port.js';
import type { PaymentProviderPort } from './provider/port.js';

export interface MoneyLogger {
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
}

export const silentLogger: MoneyLogger = { info: () => undefined, warn: () => undefined, error: () => undefined };

/**
 * Everything a money operation needs. The API builds one per app (PrismaService + DI provider);
 * the worker builds one per process. Nothing in here is request-scoped.
 */
export interface MoneyContext {
  db: MoneyDb;
  provider: PaymentProviderPort;
  config: MoneyConfig;
  now: () => Date;
  cipher: PayloadCipher;
  fingerprints: FingerprintHasher;
  downloadTokens: SignedTokenIssuer;
  /** Seller field decryption (payout bank account → provider linked account only). */
  fields: FieldDecryptor;
  riskProfiles: UserRiskProfileReader | null;
  notifier: NotificationPort | null;
  logger: MoneyLogger;
}

export function createMoneyContext(input: {
  db: MoneyDb;
  provider: PaymentProviderPort;
  config: MoneyConfig;
  encryptionKey: string;
  now?: () => Date;
  riskProfiles?: UserRiskProfileReader | null;
  notifier?: NotificationPort | null;
  logger?: MoneyLogger;
}): MoneyContext {
  return {
    db: input.db,
    provider: input.provider,
    config: input.config,
    now: input.now ?? (() => new Date()),
    cipher: new PayloadCipher(input.encryptionKey),
    fingerprints: new FingerprintHasher(input.encryptionKey),
    downloadTokens: new SignedTokenIssuer(input.encryptionKey),
    fields: new FieldDecryptor(input.encryptionKey),
    riskProfiles: input.riskProfiles ?? null,
    notifier: input.notifier ?? null,
    logger: input.logger ?? silentLogger,
  };
}

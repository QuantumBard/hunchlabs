import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const nodeEnv = (globalThis as { process?: { env?: { NODE_ENV?: string } } }).process?.env?.NODE_ENV;

/** Creates a client for an explicit URL (tests, scripts). Most code should use `prisma`. */
export function createPrismaClient(datasourceUrl?: string): PrismaClient {
  return new PrismaClient({
    ...(datasourceUrl ? { datasourceUrl } : {}),
    log: nodeEnv === 'development' ? ['warn', 'error'] : ['error'],
  });
}

/** Process-wide singleton bound to DATABASE_URL. */
export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (nodeEnv !== 'production') {
  globalForPrisma.prisma = prisma;
}

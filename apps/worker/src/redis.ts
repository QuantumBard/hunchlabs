import type { ConnectionOptions } from 'bullmq';

/**
 * BullMQ connection from REDIS_URL. Supports `redis://` and TLS `rediss://` (Upstash), ACL
 * usernames (`rediss://default:<token>@host:6379`) and a `/db` path.
 */
export function redisConnectionFromUrl(redisUrl: string): ConnectionOptions {
  const url = new URL(redisUrl);
  if (url.protocol !== 'redis:' && url.protocol !== 'rediss:') {
    throw new Error('REDIS_URL must use redis:// or rediss://');
  }
  const db = url.pathname.replace(/^\//, '');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  return {
    host,
    port: Number(url.port || 6379),
    ...(url.username ? { username: decodeURIComponent(url.username) } : {}),
    ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
    ...(db ? { db: Number(db) } : {}),
    ...(url.protocol === 'rediss:' ? { tls: { servername: host } } : {}),
    // Required by BullMQ workers (blocking commands).
    maxRetriesPerRequest: null,
  };
}

import { describe, expect, it } from 'vitest';

import { redisConnectionFromUrl } from '../src/redis.js';

describe('redisConnectionFromUrl', () => {
  it('parses local redis:// URLs', () => {
    expect(redisConnectionFromUrl('redis://localhost:6379')).toEqual({ host: 'localhost', port: 6379, maxRetriesPerRequest: null });
  });

  it('supports Upstash rediss:// with an ACL username, TLS and a db index', () => {
    expect(redisConnectionFromUrl('rediss://default:s3cr%40t@eu1-fine-cat-123.upstash.io:6380/2')).toEqual({
      host: 'eu1-fine-cat-123.upstash.io',
      port: 6380,
      username: 'default',
      password: 's3cr@t',
      db: 2,
      tls: { servername: 'eu1-fine-cat-123.upstash.io' },
      maxRetriesPerRequest: null,
    });
  });

  it('rejects other schemes', () => {
    expect(() => redisConnectionFromUrl('http://localhost:6379')).toThrow(/redis:\/\//);
  });
});

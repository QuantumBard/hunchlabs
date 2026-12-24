import { connect as netConnect, type Socket } from 'node:net';
import { connect as tlsConnect } from 'node:tls';

function encode(args: string[]): string {
  return `*${args.length}\r\n${args.map((arg) => `$${Buffer.byteLength(arg)}\r\n${arg}\r\n`).join('')}`;
}

/**
 * Dependency-free Redis readiness probe (RESP `AUTH` + `PING`). Supports `redis://` and TLS
 * `rediss://` URLs with an optional username (Upstash: `rediss://default:<token>@host:6379`).
 */
export class RedisPing {
  private readonly url: URL;

  constructor(
    redisUrl: string,
    private readonly timeoutMs = 1500,
  ) {
    this.url = new URL(redisUrl);
    if (this.url.protocol !== 'redis:' && this.url.protocol !== 'rediss:') {
      throw new Error('REDIS_URL must use redis:// or rediss://');
    }
  }

  ping(): Promise<boolean> {
    const host = this.url.hostname.replace(/^\[|\]$/g, '');
    const port = Number(this.url.port || 6379);
    const username = decodeURIComponent(this.url.username);
    const password = decodeURIComponent(this.url.password);
    const commands: string[][] = [];
    if (password) commands.push(username ? ['AUTH', username, password] : ['AUTH', password]);
    commands.push(['PING']);
    const tls = this.url.protocol === 'rediss:';

    return new Promise<boolean>((resolve) => {
      let settled = false;
      let buffer = '';
      const socket: Socket = tls ? tlsConnect({ host, port, servername: host }) : netConnect({ host, port });
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        resolve(ok);
      };
      socket.setTimeout(this.timeoutMs, () => finish(false));
      socket.once('error', () => finish(false));
      socket.once(tls ? 'secureConnect' : 'connect', () => {
        socket.write(commands.map(encode).join(''));
      });
      socket.on('data', (chunk: Buffer) => {
        buffer += chunk.toString('utf8');
        const lines = buffer.split('\r\n').filter(Boolean);
        if (lines.some((line) => line.startsWith('-'))) {
          finish(false);
          return;
        }
        if (lines.length >= commands.length) finish(lines[commands.length - 1] === '+PONG');
      });
    });
  }
}

import { cookies } from 'next/headers';

import { serverEnv } from '../env';
import { ACTIVITY_COOKIE } from './session-policy';

/** Starts the idle clock at sign-in (Route Handlers and Server Actions only). */
export async function touchActivity(): Promise<void> {
  const env = serverEnv();
  (await cookies()).set(ACTIVITY_COOKIE, String(Math.floor(Date.now() / 1000)), {
    httpOnly: true,
    sameSite: 'strict',
    secure: env.secureCookies,
    path: '/',
    maxAge: env.staffSessionIdleSec,
  });
}

export async function clearActivity(): Promise<void> {
  (await cookies()).delete(ACTIVITY_COOKIE);
}

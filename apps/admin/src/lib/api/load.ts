import { redirect } from 'next/navigation';

import { classifyApiError, type LoadError } from './errors';

export type Loaded<T> = { ok: true; data: T } | { ok: false; error: LoadError };

/**
 * Runs one server-side read for a screen. Errors become a `LoadError` the page renders
 * (`EndpointState`); a revoked staff session (401) signs the browser out instead.
 */
export async function load<T>(route: string, read: () => Promise<T>): Promise<Loaded<T>> {
  let error: LoadError;
  try {
    return { ok: true, data: await read() };
  } catch (caught) {
    error = classifyApiError(caught, route);
  }
  if (error.kind === 'session') redirect('/auth/sign-out?reason=expired');
  return { ok: false, error };
}

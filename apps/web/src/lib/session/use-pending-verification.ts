'use client';

import { useSyncExternalStore } from 'react';
import {
  getPendingVerificationSnapshot,
  subscribePendingVerification,
  type PendingVerification,
} from '@/lib/auth-flow';

function noopSubscribe(): () => void {
  return () => undefined;
}

/** `false` during SSR and hydration, `true` afterwards (no effect needed). */
export function useIsClient(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

function serverPending(): PendingVerification | null {
  return null;
}

/** The pending one-time-code flow from `sessionStorage` (`null` on the server). */
export function usePendingVerification(): PendingVerification | null {
  return useSyncExternalStore(subscribePendingVerification, getPendingVerificationSnapshot, serverPending);
}

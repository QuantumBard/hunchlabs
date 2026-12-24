'use client';

import { useEffect } from 'react';

import { heartbeatDue, idleExpired } from '@/lib/auth/session-policy';

const STORAGE_KEY = 'hl-admin-last-input';
const EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;

/**
 * Client half of the 60-minute idle limit (Plan 01 §7.3). Input in any tab counts (shared via
 * localStorage). While active it pings `/auth/activity` at most every 5 minutes so long forms
 * don't time out; once idle it signs the browser out. The middleware enforces the same limit.
 */
export function IdleWatcher({ idleSec }: { idleSec: number }) {
  useEffect(() => {
    let lastInput = Date.now();
    let lastHeartbeat = Date.now();
    const remember = () => {
      lastInput = Date.now();
      try {
        localStorage.setItem(STORAGE_KEY, String(lastInput));
      } catch {
        // Storage disabled: this tab still tracks its own input.
      }
    };
    // A full navigation on purpose: the sign-out route handler clears the session cookies, and no
    // client-side router state (rendered staff data) may survive an idle timeout.
    const signOut = () => window.location.assign(new URL('/auth/sign-out?reason=idle', window.location.origin).toString());
    const tick = () => {
      const shared = Number(localStorage.getItem(STORAGE_KEY) ?? 0);
      if (shared > lastInput) lastInput = shared;
      const now = Date.now();
      if (idleExpired(lastInput, now, idleSec)) return signOut();
      if (heartbeatDue(lastHeartbeat, lastInput, now)) {
        lastHeartbeat = now;
        void fetch('/auth/activity', { method: 'POST', credentials: 'same-origin' }).then((response) => {
          if (response.status === 401) signOut();
        });
      }
    };
    remember();
    for (const name of EVENTS) window.addEventListener(name, remember, { passive: true });
    const timer = window.setInterval(tick, 30_000);
    return () => {
      for (const name of EVENTS) window.removeEventListener(name, remember);
      window.clearInterval(timer);
    };
  }, [idleSec]);
  return null;
}

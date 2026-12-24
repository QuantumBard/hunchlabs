'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ToastBanner } from '@hunchlabs/ui';

export interface NotifyContextValue {
  /** Shows a short, polite status toast (auto-dismisses after 5 s). */
  notify: (message: string) => void;
}

const NotifyContext = createContext<NotifyContextValue | null>(null);

export function NotifyProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((next: string) => {
    if (timer.current) clearTimeout(timer.current);
    setMessage(next);
    timer.current = setTimeout(() => setMessage(null), 5_000);
  }, []);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const value = useMemo(() => ({ notify }), [notify]);
  return (
    <NotifyContext.Provider value={value}>
      {children}
      <ToastBanner message={message} onDismiss={() => setMessage(null)} />
    </NotifyContext.Provider>
  );
}

/** Works outside a provider too (falls back to a console message) so islands never crash. */
export function useNotify(): NotifyContextValue {
  const context = useContext(NotifyContext);
  return context ?? { notify: (message: string) => console.info('[notify]', message) };
}

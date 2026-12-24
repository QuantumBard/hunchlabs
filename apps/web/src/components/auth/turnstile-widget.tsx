'use client';

/**
 * Cloudflare Turnstile (Plan 01 §4.1). Active only when `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is set;
 * otherwise renders nothing and callers send no captcha token (local development). The script is
 * loaded once, in explicit-render mode.
 */
import { useEffect, useRef } from 'react';
import { turnstileSiteKey } from '@/lib/session/config';

interface TurnstileRenderOptions {
  sitekey: string;
  action?: string;
  theme?: 'auto' | 'light' | 'dark';
  callback: (token: string) => void;
  'expired-callback': () => void;
  'error-callback': () => void;
}

interface TurnstileApi {
  render(container: HTMLElement, options: TurnstileRenderOptions): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let scriptPromise: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('Turnstile unavailable')));
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error('Turnstile failed to load'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export function isTurnstileEnabled(): boolean {
  return turnstileSiteKey() !== null;
}

export interface TurnstileWidgetProps {
  /** Called with a fresh token, or `null` when it expires or fails. */
  onToken: (token: string | null) => void;
  action?: string;
  /** Change this number to get a new token (tokens are single-use). */
  resetSignal?: number;
}

export function TurnstileWidget({ onToken, action, resetSignal = 0 }: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  const siteKey = turnstileSiteKey();

  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useEffect(() => {
    if (!siteKey || !containerRef.current) return;
    let cancelled = false;
    const container = containerRef.current;
    loadTurnstile()
      .then((api) => {
        if (cancelled) return;
        widgetIdRef.current = api.render(container, {
          sitekey: siteKey,
          theme: 'auto',
          ...(action ? { action } : {}),
          callback: (token) => onTokenRef.current(token),
          'expired-callback': () => onTokenRef.current(null),
          'error-callback': () => onTokenRef.current(null),
        });
      })
      .catch(() => onTokenRef.current(null));
    return () => {
      cancelled = true;
      const id = widgetIdRef.current;
      widgetIdRef.current = null;
      if (id) window.turnstile?.remove(id);
    };
  }, [siteKey, action]);

  useEffect(() => {
    if (resetSignal === 0) return;
    const id = widgetIdRef.current;
    if (id) window.turnstile?.reset(id);
    onTokenRef.current(null);
  }, [resetSignal]);

  if (!siteKey) return null;
  return <div ref={containerRef} className="min-h-[65px]" aria-label="Security check" />;
}

/** Spread into Supabase auth options: `{ captchaToken }` only when there is one. */
export function captchaOption(token: string | null): { captchaToken?: string } {
  return token ? { captchaToken: token } : {};
}

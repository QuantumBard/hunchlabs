'use client';

import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { cn } from './utils.js';

export type ThemeMode = 'dark' | 'light';

const THEME_STORAGE_KEY = 'hunchlabs-theme';
const THEME_EVENT = 'hunchlabs-theme-change';

function applyThemeToDocument(next: ThemeMode): void {
  const root = document.documentElement;
  if (next === 'light') {
    root.classList.add('light');
    root.classList.remove('dark');
  } else {
    root.classList.add('dark');
    root.classList.remove('light');
  }
}

export interface ThemeToggleProps {
  compact?: boolean | undefined;
  className?: string | undefined;
}

/**
 * Icon-only button that toggles HunchLabs between Dark (Obsidian) and Light (Cloud) themes.
 */
export function ThemeToggle({ compact = false, className }: ThemeToggleProps) {
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const syncFromDom = () => {
      const isLight = document.documentElement.classList.contains('light');
      setTheme(isLight ? 'light' : 'dark');
    };

    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') {
        applyThemeToDocument(saved);
      }
    } catch {
      // Ignore storage access errors in restricted contexts.
    }

    syncFromDom();
    setMounted(true);

    const handleThemeChange = () => syncFromDom();
    window.addEventListener(THEME_EVENT, handleThemeChange);
    window.addEventListener('storage', handleThemeChange);
    return () => {
      window.removeEventListener(THEME_EVENT, handleThemeChange);
      window.removeEventListener('storage', handleThemeChange);
    };
  }, []);

  function handleToggle() {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    applyThemeToDocument(next);
    setTheme(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors.
    }
    window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: next }));
  }

  const label = !mounted || theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={label}
      title={label}
      aria-pressed={mounted ? theme === 'light' : undefined}
      data-testid="theme-toggle"
      className={cn(
        'inline-flex items-center justify-center rounded-full border border-slate bg-obsidian/80 text-cloud transition-colors duration-state-change hover:border-accent-red/70 hover:text-accent-red focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red shrink-0',
        compact ? 'w-9 h-9' : 'w-10 h-10',
        className,
      )}
    >
      {mounted && theme === 'light' ? (
        <Moon className="w-4 h-4" aria-hidden="true" />
      ) : (
        <Sun className="w-4 h-4" aria-hidden="true" />
      )}
    </button>
  );
}

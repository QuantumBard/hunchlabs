'use client';

import { useEffect, useState } from 'react';
import { SignInView, SignUpView } from './auth-forms';

function readHashMode(): 'signin' | 'signup' {
  if (typeof window === 'undefined') return 'signin';
  return window.location.hash === '#signup' ? 'signup' : 'signin';
}

export function AuthHashEntry() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');

  useEffect(() => {
    const sync = () => setMode(readHashMode());
    queueMicrotask(sync);
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  return mode === 'signup' ? (
    <SignUpView onSwitchMode={setMode} />
  ) : (
    <SignInView onSwitchMode={setMode} />
  );
}

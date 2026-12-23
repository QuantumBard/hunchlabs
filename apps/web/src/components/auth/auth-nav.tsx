import Link from 'next/link';

export interface AuthEntrySwitchProps {
  active: 'signin' | 'signup';
  onSelectMode?: ((mode: 'signin' | 'signup') => void) | undefined;
}

export function AuthEntrySwitch({ active, onSelectMode }: AuthEntrySwitchProps) {
  const baseClass =
    'min-h-[38px] rounded-full flex items-center justify-center font-label text-label-sm transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red';

  if (onSelectMode) {
    return (
      <nav
        aria-label="Account entry"
        className="grid grid-cols-2 rounded-full bg-carbon border border-slate p-1 gap-1"
      >
        <a
          href="#signin"
          onClick={(e) => {
            e.preventDefault();
            window.history.replaceState(null, '', '#signin');
            onSelectMode('signin');
          }}
          aria-current={active === 'signin' ? 'page' : undefined}
          className={`${baseClass} ${
            active === 'signin'
              ? 'bg-dark-primary text-dark-on-primary'
              : 'text-muted hover:text-cloud'
          }`}
        >
          Sign in
        </a>
        <a
          href="#signup"
          onClick={(e) => {
            e.preventDefault();
            window.history.replaceState(null, '', '#signup');
            onSelectMode('signup');
          }}
          aria-current={active === 'signup' ? 'page' : undefined}
          className={`${baseClass} ${
            active === 'signup'
              ? 'bg-dark-primary text-dark-on-primary'
              : 'text-muted hover:text-cloud'
          }`}
        >
          Create account
        </a>
      </nav>
    );
  }

  return (
    <nav
      aria-label="Account entry"
      className="grid grid-cols-2 rounded-full bg-carbon border border-slate p-1 gap-1"
    >
      <Link
        href="/auth/signin"
        aria-current={active === 'signin' ? 'page' : undefined}
        className={`${baseClass} ${
          active === 'signin'
            ? 'bg-dark-primary text-dark-on-primary'
            : 'text-muted hover:text-cloud'
        }`}
      >
        Sign in
      </Link>
      <Link
        href="/auth/signup"
        aria-current={active === 'signup' ? 'page' : undefined}
        className={`${baseClass} ${
          active === 'signup'
            ? 'bg-dark-primary text-dark-on-primary'
            : 'text-muted hover:text-cloud'
        }`}
      >
        Create account
      </Link>
    </nav>
  );
}

export function AuthStepIndicator({ step }: { step: 1 | 2 }) {
  return (
    <div className="flex items-center gap-gutter-sm" aria-label="Authentication progress">
      <div className="flex items-center gap-gutter-xs">
        <span
          className={`w-6 h-6 rounded-full flex items-center justify-center font-label text-label-sm tabular-nums ${
            step === 2
              ? 'border border-accent-red bg-obsidian text-accent-red'
              : 'bg-dark-primary text-dark-on-primary'
          }`}
        >
          1
        </span>
        <span className={`font-label text-label-sm ${step === 1 ? 'text-cloud' : 'text-muted'}`}>
          Credentials
        </span>
      </div>
      <div className="flex-1 h-px bg-slate" />
      <div className="flex items-center gap-gutter-xs">
        <span
          className={`w-6 h-6 rounded-full flex items-center justify-center font-label text-label-sm tabular-nums ${
            step === 2
              ? 'bg-dark-primary text-dark-on-primary'
              : 'border border-slate bg-obsidian text-muted'
          }`}
        >
          2
        </span>
        <span className={`font-label text-label-sm ${step === 2 ? 'text-cloud' : 'text-muted'}`}>
          OTP Verify
        </span>
      </div>
    </div>
  );
}

export function AuthAlert({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="rounded-sm bg-primary-container border border-error p-gutter-sm font-label text-label-sm text-on-primary-container"
    >
      {message}
    </div>
  );
}

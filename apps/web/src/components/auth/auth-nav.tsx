import Link from 'next/link';

export interface AuthEntrySwitchProps {
  active: 'signin' | 'signup';
  onSelectMode?: ((mode: 'signin' | 'signup') => void) | undefined;
  /** Query string (without `?`) carried between the two tabs, e.g. `redirect` and `intent`. */
  query?: string | undefined;
}

const TAB_BASE =
  'min-h-[38px] rounded-full flex items-center justify-center font-label text-label-sm transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red';

function tabClass(selected: boolean): string {
  return `${TAB_BASE} ${selected ? 'bg-dark-primary text-dark-on-primary' : 'text-muted hover:text-cloud'}`;
}

export function AuthEntrySwitch({ active, onSelectMode, query }: AuthEntrySwitchProps) {
  if (onSelectMode) {
    return (
      <nav aria-label="Account entry" className="grid grid-cols-2 rounded-full bg-carbon border border-slate p-1 gap-1">
        {(['signin', 'signup'] as const).map((mode) => (
          <a
            key={mode}
            href={`#${mode}`}
            onClick={(event) => {
              event.preventDefault();
              window.history.replaceState(null, '', `#${mode}`);
              onSelectMode(mode);
            }}
            aria-current={active === mode ? 'page' : undefined}
            className={tabClass(active === mode)}
          >
            {mode === 'signin' ? 'Sign in' : 'Create account'}
          </a>
        ))}
      </nav>
    );
  }

  const suffix = query ? `?${query}` : '';
  return (
    <nav aria-label="Account entry" className="grid grid-cols-2 rounded-full bg-carbon border border-slate p-1 gap-1">
      <Link
        href={`/auth/signin${suffix}`}
        aria-current={active === 'signin' ? 'page' : undefined}
        className={tabClass(active === 'signin')}
      >
        Sign in
      </Link>
      <Link
        href={`/auth/signup${suffix}`}
        aria-current={active === 'signup' ? 'page' : undefined}
        className={tabClass(active === 'signup')}
      >
        Create account
      </Link>
    </nav>
  );
}

const STEP_LABELS: Record<1 | 2, string> = { 1: 'Mobile or email', 2: 'Enter code' };

export function AuthStepIndicator({ step }: { step: 1 | 2 }) {
  return (
    <div className="flex items-center gap-gutter-sm" aria-label={`Step ${step} of 2: ${STEP_LABELS[step]}`}>
      {([1, 2] as const).map((index) => (
        <div key={index} className="contents">
          {index === 2 ? <div className="flex-1 h-px bg-slate" aria-hidden="true" /> : null}
          <div className="flex items-center gap-gutter-xs">
            <span
              aria-hidden="true"
              className={`w-6 h-6 rounded-full flex items-center justify-center font-label text-label-sm tabular-nums ${
                index === step
                  ? 'bg-dark-primary text-dark-on-primary'
                  : index < step
                    ? 'border border-accent-red bg-obsidian text-accent-red'
                    : 'border border-slate bg-obsidian text-muted'
              }`}
            >
              {index}
            </span>
            <span className={`font-label text-label-sm ${index === step ? 'text-cloud' : 'text-muted'}`}>
              {STEP_LABELS[index]}
            </span>
          </div>
        </div>
      ))}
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

/** Neutral status line (sent, saved, …). */
export function AuthNotice({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-sm bg-obsidian border border-slate p-gutter-sm font-label text-label-sm text-cloud"
    >
      {message}
    </div>
  );
}

'use client';

import type { ReactNode } from 'react';
import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string | undefined;
  autoComplete?: 'current-password' | 'new-password' | undefined;
  required?: boolean | undefined;
  hint?: string | undefined;
  labelAction?: ReactNode | undefined;
}

export function PasswordField({
  id,
  label,
  value,
  onChange,
  placeholder,
  autoComplete = 'current-password',
  required = true,
  hint,
  labelAction,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="flex flex-col gap-gutter-xs">
      <div className="flex items-center justify-between gap-gutter-sm">
        <label htmlFor={id} className="font-label text-label-sm text-cloud">
          {label}
          {required ? <span className="text-accent-red ml-0.5">*</span> : null}
        </label>
        {labelAction}
      </div>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          required={required}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={hint ? `${id}-hint` : undefined}
          className="w-full min-h-[44px] rounded-sm bg-obsidian border border-slate text-cloud px-3 py-2 pr-11 font-body text-body-md placeholder:text-muted/60 focus:outline-none focus:border-accent-red focus:ring-2 focus:ring-accent-red"
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute inset-y-0 right-0 px-3 flex items-center text-muted hover:text-cloud focus-visible:outline-none focus-visible:text-accent-red"
        >
          {visible ? (
            <EyeOff className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Eye className="w-4 h-4" aria-hidden="true" />
          )}
        </button>
      </div>
      {hint ? (
        <span id={`${id}-hint`} className="font-label text-label-sm text-muted">
          {hint}
        </span>
      ) : null}
    </div>
  );
}

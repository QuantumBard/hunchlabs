'use client';

import type {
  InputHTMLAttributes,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
  ReactNode,
} from 'react';
import { useRef } from 'react';
import { cn } from './utils.js';

interface FieldWrapperProps {
  id: string;
  label: string;
  required?: boolean | undefined;
  error?: string | undefined;
  hint?: string | undefined;
  children: ReactNode;
}

function FieldWrapper({ id, label, required, error, hint, children }: FieldWrapperProps) {
  return (
    <div className="flex flex-col gap-gutter-xs">
      <label htmlFor={id} className="font-label text-label-sm text-cloud">
        {label}
        {required ? <span className="text-accent-red ml-0.5">*</span> : null}
      </label>
      {children}
      {error ? (
        <span id={`${id}-error`} role="alert" className="font-label text-label-sm text-accent-red">
          {error}
        </span>
      ) : hint ? (
        <span id={`${id}-hint`} className="font-label text-label-sm text-muted">
          {hint}
        </span>
      ) : null}
    </div>
  );
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
}

export function Input({ id, label, required, error, hint, className, ...props }: InputProps) {
  return (
    <FieldWrapper id={id} label={label} required={required} error={error} hint={hint}>
      <input
        id={id}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={cn(
          'w-full min-h-[44px] rounded-sm bg-obsidian border px-3 py-2 font-body text-body-md text-cloud placeholder:text-muted/60 focus:outline-none focus:ring-2 focus:ring-accent-red',
          error ? 'border-error' : 'border-slate focus:border-accent-red',
          className,
        )}
        {...props}
      />
    </FieldWrapper>
  );
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  id: string;
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
}

export function Textarea({ id, label, required, error, hint, className, ...props }: TextareaProps) {
  return (
    <FieldWrapper id={id} label={label} required={required} error={error} hint={hint}>
      <textarea
        id={id}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={cn(
          'w-full rounded-sm bg-obsidian border px-3 py-2 font-body text-body-md text-cloud placeholder:text-muted/60 focus:outline-none focus:ring-2 focus:ring-accent-red',
          error ? 'border-error' : 'border-slate focus:border-accent-red',
          className,
        )}
        {...props}
      />
    </FieldWrapper>
  );
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  id: string;
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
  children: ReactNode;
}

export function Select({ id, label, required, error, hint, className, children, ...props }: SelectProps) {
  return (
    <FieldWrapper id={id} label={label} required={required} error={error} hint={hint}>
      <select
        id={id}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={cn(
          'w-full min-h-[44px] rounded-sm bg-obsidian border px-3 py-2 font-body text-body-md text-cloud focus:outline-none focus:ring-2 focus:ring-accent-red',
          error ? 'border-error' : 'border-slate focus:border-accent-red',
          className,
        )}
        {...props}
      >
        {children}
      </select>
    </FieldWrapper>
  );
}

export interface CheckboxFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  id: string;
  label: ReactNode;
}

export function CheckboxField({ id, label, className, ...props }: CheckboxFieldProps) {
  return (
    <label htmlFor={id} className={cn('flex items-start gap-gutter-sm cursor-pointer min-h-[44px] py-1', className)}>
      <input
        id={id}
        type="checkbox"
        className="mt-1 h-4 w-4 shrink-0 rounded-sm bg-obsidian border border-slate text-signal-red accent-signal-red focus:ring-2 focus:ring-accent-red"
        {...props}
      />
      <span className="font-body text-body-md text-muted leading-snug">{label}</span>
    </label>
  );
}

export interface OtpInputProps {
  value: string;
  onChange: (next: string) => void;
  length?: number;
  disabled?: boolean;
}

export function OtpInput({ value, onChange, length = 6, disabled = false }: OtpInputProps) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length }, (_, idx) => value[idx] ?? '');

  function handleDigitChange(index: number, raw: string) {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const next = digits.map((d, i) => (i === index ? '' : d)).join('');
      onChange(next);
      return;
    }

    if (cleaned.length > 1) {
      const pasted = cleaned.slice(0, length);
      onChange(pasted);
      const targetIdx = Math.min(pasted.length - 1, length - 1);
      inputRefs.current[targetIdx]?.focus();
      return;
    }

    const nextDigits = [...digits];
    nextDigits[index] = cleaned;
    onChange(nextDigits.join(''));
    if (index < length - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(index: number, key: string) {
    if (key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (key === 'ArrowRight' && index < length - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  return (
    <div className="grid grid-cols-6 gap-gutter-sm" role="group" aria-label="6-digit verification code">
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => {
            inputRefs.current[index] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          maxLength={length}
          disabled={disabled}
          value={digit}
          aria-label={`OTP digit ${index + 1}`}
          onChange={(e) => handleDigitChange(index, e.target.value)}
          onKeyDown={(e) => handleKeyDown(index, e.key)}
          className="w-full h-12 text-center rounded-sm bg-obsidian border border-slate text-cloud font-title text-title-lg tabular-nums focus:outline-none focus:border-accent-red focus:ring-2 focus:ring-accent-red disabled:opacity-50"
        />
      ))}
    </div>
  );
}

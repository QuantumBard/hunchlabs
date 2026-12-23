import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from './utils.js';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant | undefined;
  size?: ButtonSize | undefined;
  loading?: boolean | undefined;
  icon?: ReactNode | undefined;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-dark-primary text-dark-on-primary hover:bg-signal-red hover:-translate-y-0.5 active:translate-y-0 border border-transparent',
  secondary:
    'border border-slate bg-carbon/80 text-cloud hover:border-muted hover:bg-slate/60',
  ghost:
    'border border-transparent bg-transparent text-muted hover:text-cloud hover:bg-carbon/60',
  destructive:
    'border border-error bg-primary-container/50 text-on-primary-container hover:bg-error hover:text-dark-on-primary',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[36px] px-3.5 py-1.5 text-label-sm',
  md: 'min-h-[44px] px-gutter-lg py-2.5 text-label-lg',
  lg: 'min-h-[48px] px-gutter-xl py-3 text-label-lg',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  icon,
  className,
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  const isDisabled = disabled || loading;

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex items-center justify-center gap-gutter-sm rounded-full font-label transition-all duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red',
        isDisabled
          ? 'cursor-not-allowed opacity-60 bg-slate text-muted border border-slate hover:translate-y-0'
          : VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      {...props}
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" /> : icon}
      <span>{children}</span>
    </button>
  );
}

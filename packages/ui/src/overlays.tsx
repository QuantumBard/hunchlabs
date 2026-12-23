'use client';

import type { ReactNode } from 'react';
import { useEffect, useRef } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { cn } from './utils.js';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string | undefined;
  maxWidthClass?: string | undefined;
  children: ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  description,
  maxWidthClass = 'max-w-lg',
  children,
}: ModalProps) {
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="hl-modal-title"
      aria-describedby={description ? 'hl-modal-desc' : undefined}
      className="fixed inset-0 z-50 bg-obsidian/80 backdrop-blur-sm p-gutter-md flex items-center justify-center overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className={cn(
          'w-full rounded-md bg-carbon border border-slate red-edge-top shadow-[0_24px_60px_-15px_rgba(0,0,0,0.9)] p-gutter-lg flex flex-col gap-gutter-md max-h-[90vh] overflow-y-auto',
          maxWidthClass,
        )}
      >
        <div className="flex items-start justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <h2 id="hl-modal-title" className="font-title text-title-lg text-cloud">
              {title}
            </h2>
            {description ? (
              <p id="hl-modal-desc" className="font-body text-body-md text-muted">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-slate bg-obsidian text-cloud hover:border-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export interface ToastBannerProps {
  message: string | null;
  onDismiss?: () => void;
}

export function ToastBanner({ message, onDismiss }: ToastBannerProps) {
  if (!message) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-6 right-6 z-50 max-w-sm rounded-md bg-carbon border border-accent-red/60 px-gutter-md py-3 shadow-[0_20px_48px_-14px_rgba(0,0,0,0.9)] flex items-center gap-gutter-sm"
    >
      <CheckCircle2 className="w-4 h-4 text-accent-red shrink-0" aria-hidden="true" />
      <span className="font-label text-label-sm text-cloud">{message}</span>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="ml-2 text-muted hover:text-cloud focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red rounded-full p-0.5"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

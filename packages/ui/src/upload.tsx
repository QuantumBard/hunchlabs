'use client';

import { useId, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { FileUp, FileCheck2, FileWarning, Loader2, X } from 'lucide-react';
import { cn } from './utils.js';

/** `10485760` → "10 MB", `1536` → "1.5 KB". */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const rounded = value >= 10 || Number.isInteger(value) ? Math.round(value).toString() : value.toFixed(1).replace(/\.0$/, '');
  return `${rounded} ${units[unit]}`;
}

export type FileUploadStatus = 'idle' | 'uploading' | 'done' | 'error';

export interface FileDropzoneProps {
  label: string;
  hint?: string | undefined;
  /** `accept` attribute, e.g. "image/jpeg,image/png,application/pdf". */
  accept?: string | undefined;
  multiple?: boolean | undefined;
  disabled?: boolean | undefined;
  required?: boolean | undefined;
  /** Rejects bigger files client-side before `onFiles` (the API enforces the real limit). */
  maxSizeBytes?: number | undefined;
  status?: FileUploadStatus | undefined;
  /** Text for the current status, e.g. "Uploading label-front.png…". */
  statusText?: string | undefined;
  error?: string | undefined;
  onFiles: (files: File[]) => void;
  children?: ReactNode;
  className?: string | undefined;
}

function acceptsType(accept: string | undefined, file: File): boolean {
  if (!accept) return true;
  const tokens = accept.split(',').map((token) => token.trim().toLowerCase()).filter(Boolean);
  if (tokens.length === 0) return true;
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  return tokens.some((token) => {
    if (token.startsWith('.')) return name.endsWith(token);
    if (token.endsWith('/*')) return type.startsWith(token.slice(0, -1));
    return type === token;
  });
}

/** Accessible file picker with drag and drop. Purely presentational: the caller performs the upload. */
export function FileDropzone({
  label,
  hint,
  accept,
  multiple = false,
  disabled = false,
  required,
  maxSizeBytes,
  status = 'idle',
  statusText,
  error,
  onFiles,
  children,
  className,
}: FileDropzoneProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const busy = status === 'uploading';
  const shownError = error ?? localError ?? undefined;

  function accept_(list: FileList | null) {
    if (!list || list.length === 0) return;
    const files = Array.from(list).slice(0, multiple ? list.length : 1);
    const wrongType = files.find((file) => !acceptsType(accept, file));
    if (wrongType) {
      setLocalError(`${wrongType.name} is not a supported file type.`);
      return;
    }
    const tooBig = maxSizeBytes ? files.find((file) => file.size > maxSizeBytes) : undefined;
    if (tooBig && maxSizeBytes) {
      setLocalError(`${tooBig.name} is larger than ${formatFileSize(maxSizeBytes)}.`);
      return;
    }
    setLocalError(null);
    onFiles(files);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (disabled || busy) return;
    accept_(event.dataTransfer.files);
  }

  const Icon = busy ? Loader2 : status === 'done' ? FileCheck2 : shownError ? FileWarning : FileUp;
  const describedBy = [hint ? `${inputId}-hint` : null, shownError ? `${inputId}-error` : null, statusText ? `${inputId}-status` : null]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={cn('flex flex-col gap-gutter-xs', className)}>
      <label htmlFor={inputId} className="font-label text-label-sm text-cloud">
        {label}
        {required ? <span className="ml-0.5 text-accent-red">*</span> : null}
      </label>
      <div
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled && !busy) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          'relative flex flex-col items-center justify-center gap-gutter-xs rounded-sm border border-dashed px-gutter-md py-gutter-lg text-center transition-colors duration-state-change',
          dragging ? 'border-accent-red bg-primary-container/30' : shownError ? 'border-error' : 'border-slate bg-obsidian',
          disabled ? 'opacity-60' : null,
        )}
      >
        <Icon className={cn('h-6 w-6 text-muted', busy ? 'animate-spin' : null)} aria-hidden="true" />
        <p className="font-body text-body-md text-cloud">
          <button
            type="button"
            disabled={disabled || busy}
            onClick={() => inputRef.current?.click()}
            className="font-label text-label-lg text-accent-red underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red disabled:cursor-not-allowed"
          >
            Choose {multiple ? 'files' : 'a file'}
          </button>{' '}
          or drag {multiple ? 'them' : 'it'} here
        </p>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          className="sr-only"
          accept={accept}
          multiple={multiple}
          disabled={disabled || busy}
          required={required}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={describedBy || undefined}
          onChange={(event) => {
            accept_(event.currentTarget.files);
            event.currentTarget.value = '';
          }}
        />
        {children}
      </div>
      {statusText ? (
        <span id={`${inputId}-status`} role="status" className="font-label text-label-sm text-muted">
          {statusText}
        </span>
      ) : null}
      {shownError ? (
        <span id={`${inputId}-error`} role="alert" className="font-label text-label-sm text-accent-red">
          {shownError}
        </span>
      ) : hint ? (
        <span id={`${inputId}-hint`} className="font-label text-label-sm text-muted">
          {hint}
        </span>
      ) : null}
    </div>
  );
}

export interface UploadedFileRowProps {
  name: string;
  sizeBytes?: number | undefined;
  status: FileUploadStatus;
  detail?: ReactNode;
  onRemove?: (() => void) | undefined;
  removeLabel?: string | undefined;
}

/** One uploaded (or uploading) file with its state and an optional remove action. */
export function UploadedFileRow({ name, sizeBytes, status, detail, onRemove, removeLabel = 'Remove' }: UploadedFileRowProps) {
  const Icon = status === 'uploading' ? Loader2 : status === 'error' ? FileWarning : FileCheck2;
  return (
    <div className="flex items-center gap-gutter-sm rounded-sm border border-slate bg-carbon px-gutter-md py-gutter-sm">
      <Icon
        className={cn('h-4 w-4 shrink-0', status === 'error' ? 'text-accent-red' : 'text-muted', status === 'uploading' ? 'animate-spin' : null)}
        aria-hidden="true"
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-label text-label-lg text-cloud">{name}</span>
        <span className="font-label text-label-sm text-muted">
          {typeof sizeBytes === 'number' ? formatFileSize(sizeBytes) : null}
          {detail ? <> {typeof sizeBytes === 'number' ? '· ' : null}{detail}</> : null}
        </span>
      </div>
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`${removeLabel} ${name}`}
          className="rounded-sm p-1 text-muted hover:text-cloud focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

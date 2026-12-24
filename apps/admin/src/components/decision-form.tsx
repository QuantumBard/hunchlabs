'use client';

import { Button, CheckboxField, Input, Select, Textarea, ToastBanner } from '@hunchlabs/ui';
import { useId, useRef, useState, useTransition } from 'react';

import type { AdminAction, AdminActionResult } from '@/lib/actions/types';
import {
  buildDecisionBody,
  DEFAULT_REASON_MIN,
  type DecisionField,
  type DecisionSpec,
  type DecisionValues,
  fieldVisible,
  validateDecision,
} from '@/lib/decisions/rules';

import { StepUpDialog } from './step-up-dialog';

function initialValues(spec: DecisionSpec): Record<string, string | boolean | undefined> {
  const values: Record<string, string | boolean | undefined> = { reason: '' };
  for (const field of spec.fields ?? []) values[field.name] = field.kind === 'checkbox' ? false : (field.defaultValue ?? '');
  return values;
}

function newKey(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 14)}-key`;
}

/**
 * Reason-required decision form. The page describes it (`DecisionSpec`); this renders it, checks
 * the rules locally, sends it through the `runAdminAction` server action and handles step-up:
 * a 401 STEP_UP_REQUIRED opens the TOTP dialog and retries with the same idempotency key.
 */
export function DecisionForm({ spec, action, showResult = false }: { spec: DecisionSpec; action: AdminAction; showResult?: boolean }) {
  const formId = useId();
  const [values, setValues] = useState(() => initialValues(spec));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [outcome, setOutcome] = useState<AdminActionResult | null>(null);
  const [stepUpOpen, setStepUpOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const keyRef = useRef<string | null>(null);
  const blocked = Boolean(spec.disabledReason);
  const awareValues: DecisionValues = spec.choiceField ? { ...values, [spec.choiceField]: values['choice'] } : values;

  function update(name: string, value: string | boolean) {
    keyRef.current = null; // a changed intent gets a new idempotency key
    setValues((current) => ({ ...current, [name]: value }));
  }

  function send() {
    startTransition(async () => {
      const result = await action({
        route: spec.route,
        params: { ...spec.params },
        body: buildDecisionBody(spec, values),
        ...(keyRef.current ? { idempotencyKey: keyRef.current } : {}),
        revalidate: spec.revalidate,
      });
      if (!result.ok && result.stepUp) {
        setStepUpOpen(true);
        return;
      }
      setOutcome(result);
      if (result.ok) {
        keyRef.current = null;
        setValues(initialValues(spec));
        setErrors({});
      } else {
        const mapped: Record<string, string> = {};
        for (const fieldError of result.fieldErrors) mapped[fieldError.path === spec.reasonField ? 'reason' : fieldError.path] = fieldError.message;
        setErrors(mapped);
      }
    });
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = validateDecision(spec, values);
    setErrors(found);
    setOutcome(null);
    if (Object.keys(found).length > 0) return;
    keyRef.current ??= newKey();
    send();
  }

  const reasonMin = spec.reasonMin ?? DEFAULT_REASON_MIN;
  return (
    <form onSubmit={submit} noValidate aria-describedby={spec.description ? `${formId}-desc` : undefined} className="flex flex-col gap-gutter-md rounded-md border border-slate bg-obsidian/40 p-gutter-lg">
      <div className="flex flex-col gap-gutter-xs">
        <h3 className="font-title text-title-md text-cloud">{spec.title}</h3>
        {spec.description ? (
          <p id={`${formId}-desc`} className="text-body-md text-muted">
            {spec.description}
          </p>
        ) : null}
      </div>
      {spec.disabledReason ? (
        <p role="note" className="rounded-md border border-warning/60 bg-warning/10 p-gutter-sm text-body-md text-cloud">
          {spec.disabledReason}
        </p>
      ) : null}

      {spec.choices && spec.choices.length > 0 ? (
        <fieldset className="flex flex-col gap-gutter-xs" disabled={blocked || pending}>
          <legend className="font-label text-label-sm text-cloud">
            Decision<span className="text-accent-red ml-0.5">*</span>
          </legend>
          <div className="flex flex-wrap gap-gutter-sm">
            {spec.choices.map((choice) => (
              <label key={choice.value} className="flex items-center gap-gutter-xs rounded-md border border-slate px-gutter-md py-gutter-xs text-body-md text-cloud">
                <input type="radio" name={`${formId}-choice`} value={choice.value} checked={values['choice'] === choice.value} onChange={() => update('choice', choice.value)} />
                {choice.label}
              </label>
            ))}
          </div>
          {errors['choice'] ? (
            <span role="alert" className="font-label text-label-sm text-accent-red">
              {errors['choice']}
            </span>
          ) : null}
        </fieldset>
      ) : null}

      {(spec.fields ?? []).filter((field) => fieldVisible(field, awareValues)).map((field) => (
        <FieldInput key={field.name} formId={formId} field={field} value={values[field.name]} error={errors[field.name]} disabled={blocked || pending} onChange={(value) => update(field.name, value)} />
      ))}

      <Textarea
        id={`${formId}-reason`}
        label={spec.reasonLabel ?? 'Reason (recorded in the audit trail)'}
        required
        rows={3}
        value={String(values['reason'] ?? '')}
        onChange={(event) => update('reason', event.target.value)}
        error={errors['reason']}
        hint={
          spec.reasonField === null
            ? `At least ${reasonMin} characters. Not sent: this API route has no reason field yet (reported to the API owner).`
            : `At least ${reasonMin} characters.`
        }
        disabled={blocked || pending}
        maxLength={spec.reasonMax ?? 500}
      />

      {outcome && !outcome.ok ? (
        <div role="alert" className="rounded-md border border-error bg-primary-container/40 p-gutter-sm text-body-md text-on-primary-container">
          {outcome.missingEndpoint ? 'Endpoint not available yet: the API does not serve this action.' : outcome.message}
          {outcome.requestId ? <span className="block font-label text-label-sm">Request {outcome.requestId}</span> : null}
        </div>
      ) : null}
      {outcome?.ok ? <ToastBanner message="Done. The decision is recorded in the audit trail." onDismiss={() => setOutcome(null)} /> : null}
      {outcome?.ok && showResult ? <ResultData data={outcome.data} /> : null}

      <div className="flex justify-end">
        <Button type="submit" variant={spec.tone === 'destructive' ? 'destructive' : 'primary'} loading={pending} disabled={blocked}>
          {spec.submitLabel}
        </Button>
      </div>
      <StepUpDialog
        open={stepUpOpen}
        onClose={() => setStepUpOpen(false)}
        onVerified={() => {
          setStepUpOpen(false);
          send();
        }}
      />
    </form>
  );
}

function FieldInput({
  formId,
  field,
  value,
  error,
  disabled,
  onChange,
}: {
  formId: string;
  field: DecisionField;
  value: string | boolean | undefined;
  error: string | undefined;
  disabled: boolean;
  onChange: (value: string | boolean) => void;
}) {
  const id = `${formId}-${field.name.replace(/\W/g, '-')}`;
  const common = { id, label: field.label, required: field.required ?? false, error, hint: field.hint, disabled };
  switch (field.kind) {
    case 'checkbox':
      return (
        <div className="flex flex-col gap-gutter-xs">
          <CheckboxField id={id} label={field.label} checked={value === true} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
          {error ? (
            <span role="alert" className="font-label text-label-sm text-accent-red">
              {error}
            </span>
          ) : null}
        </div>
      );
    case 'textarea':
      return <Textarea {...common} rows={3} maxLength={field.maxLength} value={String(value ?? '')} onChange={(event) => onChange(event.target.value)} />;
    case 'select':
      return (
        <Select {...common} value={String(value ?? '')} onChange={(event) => onChange(event.target.value)}>
          <option value="">Choose…</option>
          {(field.options ?? []).map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      );
    default:
      return (
        <Input
          {...common}
          type={field.kind === 'datetime' ? 'datetime-local' : field.kind === 'email' ? 'email' : 'text'}
          inputMode={field.kind === 'money' ? 'decimal' : field.kind === 'integer' ? 'numeric' : undefined}
          maxLength={field.maxLength}
          value={String(value ?? '')}
          onChange={(event) => onChange(event.target.value)}
        />
      );
  }
}

function ResultData({ data }: { data: unknown }) {
  if (!data || typeof data !== 'object') return null;
  const entries = Object.entries(data as Record<string, unknown>).filter(([, value]) => typeof value === 'string' || typeof value === 'number' || value === null);
  return (
    <dl className="grid grid-cols-[160px_1fr] gap-gutter-xs rounded-md border border-slate p-gutter-sm text-body-md">
      {entries.map(([key, value]) => (
        <div key={key} className="contents">
          <dt className="font-label text-label-sm text-muted">{key}</dt>
          <dd className="text-cloud">{value === null ? '—' : String(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

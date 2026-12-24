'use client';

import type { FormEvent } from 'react';
import { useState } from 'react';
import type {
  AccountDeletionStatusDto,
  ConsentChannel,
  ConsentListDto,
  ConsentPurpose,
  DataPrincipalRequestDto,
  DataPrincipalRequestListDto,
  DataRequestStatus,
  DataRequestType,
} from '@hunchlabs/contracts';
import { Badge, Button, CheckboxField, StatePanel, Textarea } from '@hunchlabs/ui';
import { AccountSection, formatDate } from '@/components/auth/account-section';
import { AuthAlert, AuthNotice } from '@/components/auth/auth-nav';
import { ReauthPrompt } from '@/components/auth/reauth-prompt';
import { useAccountResource } from '@/components/auth/use-account-resource';
import { apiRequest, hasApiErrorCode } from '@/lib/session/api';
import { describeAuthError } from '@/lib/session/auth-errors';
import { useMe } from '@/lib/session/use-me';
import { getAccessToken } from '@/lib/session/use-session';

interface ConsentToggle {
  purpose: ConsentPurpose;
  channel: ConsentChannel | null;
  label: string;
}

/** Plan 03 G6: separate opt-ins per purpose and channel; one tap to change each. */
const MARKETING_TOGGLES: ReadonlyArray<ConsentToggle> = [
  { purpose: 'hunchlabs_marketing', channel: 'email', label: 'Email' },
  { purpose: 'hunchlabs_marketing', channel: 'whatsapp', label: 'WhatsApp' },
  { purpose: 'hunchlabs_marketing', channel: 'sms', label: 'SMS' },
];
const OTHER_TOGGLES: ReadonlyArray<ConsentToggle & { description: string }> = [
  {
    purpose: 'whatsapp_updates',
    channel: 'whatsapp',
    label: 'WhatsApp updates about my orders',
    description: 'Goal reached, dispatch and refund updates on WhatsApp.',
  },
  {
    purpose: 'share_with_seller',
    channel: null,
    label: 'Share my contact with makers I pre-order from',
    description: 'So they can tell you about their future batches.',
  },
];

const REQUEST_TYPE_LABELS: Record<DataRequestType, string> = {
  ACCESS: 'Copy of my data',
  CORRECTION: 'Correction',
  ERASURE: 'Account deletion',
  GRIEVANCE: 'Grievance',
  NOMINATION: 'Nomination',
};
const REQUEST_STATUS_LABELS: Record<DataRequestStatus, string> = {
  RECEIVED: 'Received',
  PENDING_BLOCKERS: 'Waiting on open orders',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  REJECTED: 'Declined',
  CANCELLED: 'Cancelled',
};
const OPEN_STATUSES: ReadonlySet<DataRequestStatus> = new Set(['RECEIVED', 'PENDING_BLOCKERS', 'IN_PROGRESS']);

function keyOf(toggle: { purpose: string; channel: string | null }): string {
  return `${toggle.purpose}:${toggle.channel ?? ''}`;
}

function Switch({
  id,
  checked,
  busy,
  label,
  onToggle,
}: {
  id: string;
  checked: boolean;
  busy: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={busy}
      onClick={onToggle}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red disabled:opacity-60 ${
        checked ? 'bg-dark-primary border-accent-red' : 'bg-obsidian border-slate'
      }`}
    >
      <span
        aria-hidden="true"
        className={`inline-block h-4 w-4 rounded-full bg-cloud transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`}
      />
    </button>
  );
}

function RequestRow({ request }: { request: DataPrincipalRequestDto }) {
  const open = OPEN_STATUSES.has(request.status);
  return (
    <li className="flex flex-wrap items-center justify-between gap-gutter-sm py-gutter-sm border-t border-slate first:border-t-0">
      <div className="flex flex-col">
        <span className="font-body text-body-md text-cloud">{REQUEST_TYPE_LABELS[request.type]}</span>
        <span className="font-label text-label-sm text-muted">
          Requested {formatDate(request.receivedAt)}
          {open ? ` · Due by ${formatDate(request.dueBy)}` : request.resolvedAt ? ` · Closed ${formatDate(request.resolvedAt)}` : ''}
        </span>
      </div>
      <Badge tone={request.status === 'COMPLETED' ? 'success' : open ? 'warning' : 'neutral'}>
        {REQUEST_STATUS_LABELS[request.status]}
      </Badge>
    </li>
  );
}

export default function AccountPrivacyPage() {
  const { me } = useMe();
  const [version, setVersion] = useState(0);
  const consents = useAccountResource<ConsentListDto>('/me/consents', version);
  const requests = useAccountResource<DataPrincipalRequestListDto>('/me/data-requests', version);
  const deletion = useAccountResource<AccountDeletionStatusDto>('/me/deletion-request', version);
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [understood, setUnderstood] = useState(false);
  const [needsReauth, setNeedsReauth] = useState(false);

  const consentList = consents.status === 'ready' ? consents.data : null;

  function isGranted(toggle: ConsentToggle): boolean {
    const key = keyOf(toggle);
    if (key in overrides) return Boolean(overrides[key]);
    return Boolean(
      consentList?.consents.find((state) => keyOf(state) === key)?.granted,
    );
  }

  async function toggle(item: ConsentToggle) {
    if (!consentList) return;
    const key = keyOf(item);
    const next = !isGranted(item);
    setOverrides((current) => ({ ...current, [key]: next }));
    setPendingKey(key);
    setError(null);
    setNotice(null);
    try {
      const token = await getAccessToken();
      await apiRequest<unknown>('/me/consents', {
        method: 'POST',
        accessToken: token,
        body: {
          purpose: item.purpose,
          ...(item.channel ? { channel: item.channel } : {}),
          action: next ? 'GRANTED' : 'WITHDRAWN',
          noticeVersion: consentList.currentVersions.privacyNotice,
          surface: 'account_privacy',
        },
      });
      setNotice(next ? 'Saved. You’ve opted in.' : 'Saved. You’ve opted out.');
    } catch (toggleError) {
      setOverrides((current) => ({ ...current, [key]: !next }));
      setError(describeAuthError(toggleError).message);
    } finally {
      setPendingKey(null);
    }
  }

  async function requestExport() {
    setBusy('export');
    setError(null);
    setNotice(null);
    try {
      const token = await getAccessToken();
      await apiRequest<DataPrincipalRequestDto>('/me/data-export', { method: 'POST', accessToken: token, body: {} });
      setNotice('Request received. We’ll email you a download link, valid for 24 hours, when your data is ready.');
      setVersion((value) => value + 1);
    } catch (exportError) {
      setError(describeAuthError(exportError).message);
    } finally {
      setBusy(null);
    }
  }

  async function submitDeletion() {
    setBusy('delete');
    setError(null);
    setNotice(null);
    try {
      const token = await getAccessToken();
      const trimmed = reason.trim();
      await apiRequest<AccountDeletionStatusDto>('/me/deletion-request', {
        method: 'POST',
        accessToken: token,
        body: { confirm: true, ...(trimmed ? { reason: trimmed.slice(0, 500) } : {}) },
      });
      setNeedsReauth(false);
      setUnderstood(false);
      setReason('');
      setVersion((value) => value + 1);
    } catch (deleteError) {
      if (hasApiErrorCode(deleteError, 'REAUTH_REQUIRED')) {
        setNeedsReauth(true);
      } else {
        setError(describeAuthError(deleteError).message);
      }
    } finally {
      setBusy(null);
    }
  }

  function handleDeletion(event: FormEvent) {
    event.preventDefault();
    if (!understood) {
      setError('Tick the box to confirm you understand what deletion means.');
      return;
    }
    void submitDeletion();
  }

  async function cancelDeletion() {
    setBusy('cancel');
    setError(null);
    try {
      const token = await getAccessToken();
      await apiRequest<AccountDeletionStatusDto>('/me/deletion-request', { method: 'DELETE', accessToken: token });
      setNotice('Deletion cancelled. Your account stays open.');
      setVersion((value) => value + 1);
    } catch (cancelError) {
      setError(describeAuthError(cancelError).message);
    } finally {
      setBusy(null);
    }
  }

  const terms = me?.requiredConsents.find((consent) => consent.purpose === 'terms_of_service');
  const privacy = me?.requiredConsents.find((consent) => consent.purpose === 'privacy_notice');
  const deletionStatus = deletion.status === 'ready' ? deletion.data : null;
  const activeDeletion =
    deletionStatus?.request && OPEN_STATUSES.has(deletionStatus.request.status) ? deletionStatus : null;

  return (
    <>
      <div className="flex flex-col gap-gutter-xs">
        <h1 className="font-headline text-headline-md text-cloud">Privacy</h1>
        <p className="font-body text-body-md text-muted">Choose what we send you, get a copy of your data, or delete your account.</p>
      </div>

      <AuthAlert message={error} />
      <AuthNotice message={notice} />

      <AccountSection id="privacy-terms" title="Terms and Privacy Notice">
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm font-body text-body-md">
          {[
            { label: 'Terms of Service', entry: terms },
            { label: 'Privacy Notice', entry: privacy },
          ].map(({ label, entry }) => (
            <div key={label} className="rounded-sm border border-slate bg-obsidian p-gutter-sm">
              <dt className="font-label text-label-sm text-muted">{label}</dt>
              <dd className="text-cloud">
                {entry?.acceptedVersion ? `Accepted version ${entry.acceptedVersion}` : 'Not accepted yet'}
                {entry && entry.acceptedVersion && entry.acceptedVersion !== entry.currentVersion
                  ? ` (current: ${entry.currentVersion})`
                  : ''}
              </dd>
            </div>
          ))}
        </dl>
      </AccountSection>

      <AccountSection
        id="privacy-marketing"
        title="Updates from HunchLabs"
        description="News about new first batches. Each channel is separate; tap to switch it on or off."
      >
        {consents.status === 'loading' ? (
          <p className="font-body text-body-md text-muted">Loading…</p>
        ) : consents.status === 'error' ? (
          <AuthAlert message={describeAuthError(consents.error).message} />
        ) : (
          <ul className="flex flex-col">
            {MARKETING_TOGGLES.map((item) => (
              <li key={keyOf(item)} className="flex items-center justify-between gap-gutter-sm py-gutter-sm border-t border-slate first:border-t-0">
                <label htmlFor={`consent-${keyOf(item)}`} className="font-body text-body-md text-cloud">
                  {item.label}
                </label>
                <Switch
                  id={`consent-${keyOf(item)}`}
                  checked={isGranted(item)}
                  busy={pendingKey === keyOf(item)}
                  label={`HunchLabs updates by ${item.label}`}
                  onToggle={() => void toggle(item)}
                />
              </li>
            ))}
            {OTHER_TOGGLES.map((item) => (
              <li key={keyOf(item)} className="flex items-center justify-between gap-gutter-sm py-gutter-sm border-t border-slate">
                <div className="flex flex-col">
                  <label htmlFor={`consent-${keyOf(item)}`} className="font-body text-body-md text-cloud">
                    {item.label}
                  </label>
                  <span className="font-label text-label-sm text-muted">{item.description}</span>
                </div>
                <Switch
                  id={`consent-${keyOf(item)}`}
                  checked={isGranted(item)}
                  busy={pendingKey === keyOf(item)}
                  label={item.label}
                  onToggle={() => void toggle(item)}
                />
              </li>
            ))}
          </ul>
        )}
      </AccountSection>

      <AccountSection
        id="privacy-export"
        title="Your data"
        description="Get a copy of the personal data HunchLabs holds about you. We email a download link when it’s ready."
        action={
          <Button size="sm" variant="secondary" loading={busy === 'export'} onClick={() => void requestExport()}>
            Request a copy
          </Button>
        }
      >
        {requests.status === 'loading' ? (
          <p className="font-body text-body-md text-muted">Loading…</p>
        ) : requests.status === 'error' ? (
          <AuthAlert message={describeAuthError(requests.error).message} />
        ) : requests.data.requests.length === 0 ? (
          <p className="font-body text-body-md text-muted">No requests yet.</p>
        ) : (
          <ul className="flex flex-col">
            {requests.data.requests.map((request) => (
              <RequestRow key={request.id} request={request} />
            ))}
          </ul>
        )}
      </AccountSection>

      <AccountSection
        id="privacy-delete"
        title="Delete your account"
        description="Deletion is scheduled 14 days after you ask, so you can change your mind. Records we must keep by law (such as tax invoices) are retained."
      >
        {deletion.status === 'loading' ? (
          <p className="font-body text-body-md text-muted">Loading…</p>
        ) : deletion.status === 'error' ? (
          <AuthAlert message={describeAuthError(deletion.error).message} />
        ) : activeDeletion ? (
          <div className="flex flex-col gap-gutter-sm">
            {activeDeletion.blocked ? (
              <>
                <p className="font-body text-body-md text-cloud">We can’t delete your account yet:</p>
                <ul className="list-disc pl-gutter-lg font-body text-body-md text-muted">
                  {activeDeletion.request?.blockers.map((blocker) => (
                    <li key={`${blocker.source}:${blocker.code}`}>
                      {blocker.message}
                      {blocker.until ? ` (until ${formatDate(blocker.until)})` : ''}
                    </li>
                  ))}
                </ul>
                <p className="font-body text-body-sm text-muted">
                  We’ll schedule the deletion automatically once these are resolved.
                </p>
              </>
            ) : (
              <p className="font-body text-body-md text-cloud">
                Your account is scheduled for deletion
                {activeDeletion.scheduledFor ? ` on ${formatDate(activeDeletion.scheduledFor)}` : ''}. You can cancel
                until then.
              </p>
            )}
            <Button variant="secondary" size="sm" className="self-start" loading={busy === 'cancel'} onClick={() => void cancelDeletion()}>
              Cancel deletion request
            </Button>
          </div>
        ) : needsReauth ? (
          <ReauthPrompt
            me={me}
            idPrefix="delete-reauth"
            onDone={() => submitDeletion()}
            onCancel={() => setNeedsReauth(false)}
          />
        ) : (
          <form onSubmit={handleDeletion} className="flex flex-col gap-gutter-sm" noValidate>
            <Textarea
              id="delete-reason"
              label="Why are you leaving? (optional)"
              value={reason}
              maxLength={500}
              onChange={(event) => setReason(event.target.value)}
            />
            <CheckboxField
              id="delete-confirm"
              checked={understood}
              onChange={(event) => setUnderstood(event.target.checked)}
              label="I understand my account, profile and saved settings will be deleted after 14 days unless I cancel."
            />
            <Button type="submit" variant="destructive" loading={busy === 'delete'} className="self-start">
              Request account deletion
            </Button>
          </form>
        )}
      </AccountSection>

      {consents.status === 'error' && requests.status === 'error' && deletion.status === 'error' ? (
        <StatePanel
          kind="error"
          title="Privacy settings are unavailable"
          description="We couldn’t reach HunchLabs. Please try again."
          actionLabel="Try again"
          onAction={() => setVersion((value) => value + 1)}
        />
      ) : null}
    </>
  );
}

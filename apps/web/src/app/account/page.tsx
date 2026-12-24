'use client';

import type { FormEvent } from 'react';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { MeDto } from '@hunchlabs/contracts';
import { Badge, Button, Input, StatePanel } from '@hunchlabs/ui';
import { AccountSection, formatDate } from '@/components/auth/account-section';
import { AuthAlert, AuthNotice } from '@/components/auth/auth-nav';
import { ContactVerifier } from '@/components/auth/contact-verifier';
import { formatIndianMobile } from '@/lib/auth-flow';
import { apiRequest } from '@/lib/session/api';
import { describeAuthError, sanitiseErrorCode } from '@/lib/session/auth-errors';
import { loadMe, useMe } from '@/lib/session/use-me';
import { getAccessToken } from '@/lib/session/use-session';

function ContactRow({ me, field }: { me: MeDto; field: 'phone' | 'email' }) {
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const user = me.user;
  const value = field === 'phone' ? (user?.phone ?? me.auth.phone) : (user?.email ?? me.auth.email);
  const verified = field === 'phone' ? Boolean(user?.phoneVerified) : Boolean(user?.emailVerified);
  const label = field === 'phone' ? 'Mobile number' : 'Email';
  const display = value ? (field === 'phone' ? formatIndianMobile(value) : value) : 'Not added';

  return (
    <div className="flex flex-col gap-gutter-sm border-t border-slate pt-gutter-md first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex flex-col">
          <span className="font-label text-label-sm text-muted">{label}</span>
          <span className="font-body text-body-md text-cloud flex items-center gap-gutter-xs">
            {display}
            {value ? <Badge tone={verified ? 'success' : 'warning'}>{verified ? 'Verified' : 'Not verified'}</Badge> : null}
          </span>
        </div>
        {!editing ? (
          <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
            {value ? 'Change' : 'Add'}
          </Button>
        ) : null}
      </div>
      {editing ? (
        <ContactVerifier
          field={field}
          current={value}
          checkAllowance
          me={me}
          idPrefix={`account-${field}`}
          onDone={() => {
            setEditing(false);
            setNotice(field === 'phone' ? 'Mobile number updated.' : 'Email updated.');
          }}
          onCancel={() => setEditing(false)}
        />
      ) : null}
      <AuthNotice message={notice} />
    </div>
  );
}

function ProfileContent() {
  const searchParams = useSearchParams();
  const errorCode = sanitiseErrorCode(searchParams.get('error'));
  const { me, status, error: meError, refresh } = useMe();
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!me) {
    return status === 'error' ? (
      <StatePanel
        kind="error"
        title="We couldn’t load your profile"
        description={meError ? describeAuthError(meError).message : 'Please try again.'}
        requestId={meError?.requestId ?? undefined}
        actionLabel="Try again"
        onAction={() => void refresh()}
      />
    ) : (
      <StatePanel kind="loading" title="Loading your profile" description="" />
    );
  }

  const name = nameDraft ?? me.user?.name ?? '';

  async function saveName(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    setError(null);
    setNotice(null);
    if (!trimmed) {
      setError('Enter your name.');
      return;
    }
    setSaving(true);
    try {
      const token = await getAccessToken();
      await apiRequest<unknown>('/me', { method: 'PATCH', accessToken: token, body: { name: trimmed.slice(0, 160) } });
      await loadMe();
      setNameDraft(null);
      setNotice('Name saved.');
    } catch (saveError) {
      setError(describeAuthError(saveError).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="flex flex-col gap-gutter-xs">
        <h1 className="font-headline text-headline-md text-cloud">Profile</h1>
        <p className="font-body text-body-md text-muted">
          {me.user?.createdAt ? `Member since ${formatDate(me.user.createdAt)}.` : 'Your HunchLabs account.'}
        </p>
      </div>

      {errorCode ? <AuthAlert message={describeAuthError(errorCode).message} /> : null}

      <AccountSection id="profile-name" title="Your name" description="Shown on your orders and to your team.">
        <form onSubmit={saveName} className="flex flex-col sm:flex-row sm:items-end gap-gutter-sm" noValidate>
          <div className="flex-1">
            <Input
              id="profile-name-input"
              label="Name"
              autoComplete="name"
              value={name}
              onChange={(event) => setNameDraft(event.target.value)}
            />
          </div>
          <Button type="submit" loading={saving} disabled={nameDraft === null}>
            Save
          </Button>
        </form>
        <AuthAlert message={error} />
        <AuthNotice message={notice} />
      </AccountSection>

      <AccountSection
        id="profile-contacts"
        title="Mobile number and email"
        description="Used to sign in with a one-time code. Changes are confirmed with a code sent to the new number or email."
      >
        <ContactRow me={me} field="phone" />
        <ContactRow me={me} field="email" />
      </AccountSection>
    </>
  );
}

export default function AccountProfilePage() {
  return (
    <Suspense fallback={<StatePanel kind="loading" title="Loading your profile" description="" />}>
      <ProfileContent />
    </Suspense>
  );
}

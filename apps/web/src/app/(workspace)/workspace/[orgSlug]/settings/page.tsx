'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { updateOrganisationSchema, type OrganisationDto } from '@hunchlabs/contracts';
import { Button, Input, StatusBadge } from '@hunchlabs/ui';
import { WorkspaceShell } from '@/components/workspace-shell';
import { issuesToErrors } from '@/components/seller/fields';
import { slugify } from '@/components/seller/model/slug';
import { Facts, Notice, QueryState, Section, useAction } from '@/components/seller/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { refreshMe } from '@/hooks/use-me';
import { useNotify } from '@/hooks/use-notify';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { apiFieldErrors } from '@/lib/api/errors';
import { formatIstDate } from '@/lib/public-data/format';
import { stateName } from '@/lib/public-data/india';

function OrganisationForm({ organisation, onSaved }: { organisation: OrganisationDto; onSaved: (next: OrganisationDto) => void }) {
  const router = useRouter();
  const { api, can } = useSellerOrg();
  const { notify } = useNotify();
  const save = useAction();
  const editable = can('workspace:manage');
  const [displayName, setDisplayName] = useState(organisation.displayName);
  const [slug, setSlug] = useState(organisation.slug);
  const [website, setWebsite] = useState(organisation.website ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const slugLocked = Boolean(organisation.slugLockedAt);

  async function onSubmit() {
    const parsed = updateOrganisationSchema.safeParse({
      displayName: displayName.trim(),
      ...(!slugLocked && slug !== organisation.slug ? { slug } : {}),
      website: website.trim() ? website.trim() : null,
    });
    if (!parsed.success) {
      setErrors(issuesToErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    const result = await save.run(() => api.sellers.updateOrganisation(organisation.id, parsed.data));
    if (result.ok) {
      notify('Workspace saved.');
      onSaved(result.value);
      if (result.value.slug !== organisation.slug) {
        await refreshMe();
        router.replace(`/workspace/${result.value.slug}/settings`);
      }
    } else {
      setErrors(apiFieldErrors(result.error));
    }
  }

  return (
    <fieldset className="grid grid-cols-1 gap-gutter-md md:grid-cols-2" disabled={!editable}>
      <Input id="org-display" label="Brand name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} error={errors.displayName} />
      <Input
        id="org-slug-edit"
        label="Brand address"
        value={slug}
        disabled={slugLocked || !editable}
        onChange={(e) => setSlug(slugify(e.target.value))}
        error={errors.slug}
        hint={slugLocked ? `Locked on ${formatIstDate(organisation.slugLockedAt!)} when your first batch went live.` : `/brands/${slug}`}
      />
      <Input id="org-website" type="url" label="Website (optional)" value={website} onChange={(e) => setWebsite(e.target.value)} error={errors.website} />
      <Notice error={save.error} className="md:col-span-2" />
      {editable ? (
        <div className="md:col-span-2">
          <Button loading={save.pending} onClick={() => void onSubmit()}>
            Save
          </Button>
        </div>
      ) : null}
    </fieldset>
  );
}

/** Workspace settings: brand details, plus links to verification, payouts and team. */
export default function SellerSettingsPage() {
  const { api, basePath, organisationId, orgSlug, can } = useSellerOrg();
  const organisation = useApiQuery<OrganisationDto>(`organisation:${orgSlug}`, (signal) => api.sellers.organisation(organisationId, { signal }));
  return (
    <WorkspaceShell pageTitle="Settings">
      <Section title="Workspace">
        <QueryState query={organisation} loadingLabel="Loading workspace">
          {(data) => (
            <div className="flex flex-col gap-gutter-lg">
              <Facts
                items={[
                  { label: 'Verification', value: <StatusBadge kind="seller" status={data.verificationStatus} /> },
                  { label: 'Seller tier', value: data.tier.toLowerCase() },
                  { label: 'Home state', value: data.homeStateCode ? stateName(data.homeStateCode) : '—' },
                  { label: 'Created', value: formatIstDate(data.createdAt) },
                ]}
              />
              <OrganisationForm key={data.updatedAt} organisation={data} onSaved={organisation.setData} />
            </div>
          )}
        </QueryState>
      </Section>
      <Section title="Business details and payouts" description="Legal details, contacts shown to buyers, documents and the payout account live in Verification.">
        <div className="flex flex-wrap gap-gutter-md">
          <Link href={`${basePath}/onboarding`} className="font-label text-label-lg text-accent-red hover:underline">
            Business details
          </Link>
          {can('member:read') ? (
            <Link href={`${basePath}/team`} className="font-label text-label-lg text-accent-red hover:underline">
              Team
            </Link>
          ) : null}
          <Link href="/account" className="font-label text-label-lg text-accent-red hover:underline">
            Your account and security
          </Link>
        </div>
      </Section>
    </WorkspaceShell>
  );
}

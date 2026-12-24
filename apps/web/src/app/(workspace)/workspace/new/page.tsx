'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  createOrganisationSchema,
  legalEntityTypeSchema,
  redeemInviteCodeSchema,
  type CategoryDto,
  type LegalEntityType,
  type RedeemInviteCodeResultDto,
  type SlugAvailabilityDto,
} from '@hunchlabs/contracts';
import { Button, Card, Input, Select, StatePanel, humaniseEnum } from '@hunchlabs/ui';
import { WorkspaceShell } from '@/components/workspace-shell';
import { checkoutAttributionTouch } from '@/components/buyer/checkout/attribution';
import { slugify } from '@/components/seller/model/slug';
import { Notice, useAction } from '@/components/seller/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { refreshMe, signInHref, useMe } from '@/hooks/use-me';
import { getBrowserApi } from '@/lib/api/browser';
import { apiErrorCode, apiFieldErrors } from '@/lib/api/errors';
import { readAttributionInBrowser } from '@/lib/attribution';
import { INDIAN_STATE_OPTIONS } from '@/lib/public-data/india';
import { apiRequest } from '@/lib/session/api';
import { getAccessToken } from '@/lib/session/use-session';

const AUDIENCE_BUCKETS = ['<500', '500-2k', '2k-10k', '10k-50k', '>50k'] as const;
const CHANNELS = ['whatsapp', 'instagram', 'youtube', 'website', 'offline_events', 'marketplaces', 'other'] as const;
const CHANNEL_LABELS: Record<(typeof CHANNELS)[number], string> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  youtube: 'YouTube',
  website: 'Website or email list',
  offline_events: 'Markets and events',
  marketplaces: 'Marketplaces',
  other: 'Other',
};

/** `/workspace/new`: create an organisation (Plan 02 §3.1 step 1). */
export default function NewWorkspacePage() {
  const router = useRouter();
  const api = getBrowserApi();
  const { me, loading, phoneVerified } = useMe();
  const categories = useApiQuery<CategoryDto[]>(me ? 'categories' : null, (signal) => api.catalog.categories({ signal }));
  const action = useAction();

  const [displayName, setDisplayName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [legalEntityType, setLegalEntityType] = useState<LegalEntityType | ''>('');
  const [primaryCategoryId, setPrimaryCategoryId] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [audience, setAudience] = useState('');
  const [channels, setChannels] = useState<string[]>([]);
  const [availability, setAvailability] = useState<SlugAvailabilityDto | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Invite links carry the code (/workspace/new?code=…). The form renders only after /me loads, so
  // reading the URL in the initial state never differs from the server-rendered markup.
  const [inviteCode, setInviteCode] = useState(() =>
    typeof window === 'undefined' ? '' : (new URLSearchParams(window.location.search).get('code') ?? '').toUpperCase(),
  );
  const [inviteRequired, setInviteRequired] = useState(false);
  const [redeeming, setRedeeming] = useState(false);

  const effectiveSlug = slugEdited ? slug : slugify(displayName);

  useEffect(() => {
    if (effectiveSlug.length < 3) return;
    const timer = setTimeout(() => {
      api.sellers.slugAvailability(effectiveSlug).then(setAvailability, () => setAvailability(null));
    }, 400);
    return () => clearTimeout(timer);
  }, [api, effectiveSlug]);

  const leafCategories = useMemo(
    () => (categories.data ?? []).filter((category) => category.status === 'ACTIVE' && category.preorderEnabled && category.complianceSchemaId),
    [categories.data],
  );

  if (loading) return <WorkspaceShell pageTitle="New workspace"><StatePanel kind="loading" title="Loading" description="" /></WorkspaceShell>;
  if (!me) {
    return (
      <WorkspaceShell pageTitle="New workspace">
        <StatePanel kind="permission" title="Sign in first" description="Create your maker workspace after signing in." actionLabel="Sign in" actionHref={signInHref('/workspace/new')} />
      </WorkspaceShell>
    );
  }
  if (!phoneVerified) {
    return (
      <WorkspaceShell pageTitle="New workspace">
        <StatePanel
          kind="permission"
          title="Verify your phone number"
          description="Makers need a verified mobile number before creating a workspace."
          actionLabel="Verify phone"
          actionHref="/account?verify=phone&redirect=%2Fworkspace%2Fnew"
        />
      </WorkspaceShell>
    );
  }

  const sellerAccess = Boolean(me.user?.sellerAccessGranted);

  /** Redeems the typed seller invite code (`POST /v1/invite-codes/redeem`); false with a field error otherwise. */
  async function redeemInvite(): Promise<boolean> {
    const parsed = redeemInviteCodeSchema.safeParse({ code: inviteCode });
    if (!parsed.success) {
      setErrors({ inviteCode: 'Check the code: 8 or more letters, numbers or hyphens.' });
      return false;
    }
    setRedeeming(true);
    try {
      const result = await apiRequest<RedeemInviteCodeResultDto>('/invite-codes/redeem', {
        method: 'POST',
        accessToken: await getAccessToken(),
        body: parsed.data,
      });
      if (!result.sellerAccessGranted) {
        setErrors({ inviteCode: 'This invite is for buyers. Ask us for a seller invite code.' });
        return false;
      }
      await refreshMe();
      return true;
    } catch (error) {
      setErrors({ inviteCode: error instanceof Error && error.message ? error.message : "This invite code couldn't be redeemed." });
      return false;
    } finally {
      setRedeeming(false);
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const attribution = checkoutAttributionTouch(readAttributionInBrowser().attribution);
    const body = {
      displayName: displayName.trim(),
      slug: effectiveSlug,
      legalEntityType,
      primaryCategoryId,
      stateCode,
      ...(audience || channels.length
        ? {
            onboardingProfile: {
              ...(audience ? { audienceSizeBucket: audience } : {}),
              ...(channels.length ? { mainChannels: channels } : {}),
            },
          }
        : {}),
      ...(attribution ? { attribution } : {}),
    };
    const parsed = createOrganisationSchema.safeParse(body);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!(key in next)) next[key] = issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    if (!sellerAccess && inviteCode.trim() && !(await redeemInvite())) return;
    const result = await action.run(() => api.sellers.createOrganisation(parsed.data));
    if (result.ok) {
      await refreshMe();
      router.push(`/workspace/${result.value.slug}/onboarding`);
    } else if (apiErrorCode(result.error) === 'SELLER_ACCESS_REQUIRED') {
      action.clear();
      setInviteRequired(true);
      setErrors({ inviteCode: 'Seller sign-up is invite-only during the pilot. Enter the code from your invite to continue.' });
    } else {
      setErrors(apiFieldErrors(result.error));
    }
  }

  const slugHint =
    availability && availability.slug === effectiveSlug
      ? availability.available
        ? `hunchlabs.in/brands/${effectiveSlug} is available.`
        : `Not available${availability.suggestions.length ? `. Try ${availability.suggestions.join(', ')}` : ''}.`
      : 'Your public brand address. It locks when your first batch goes live.';

  return (
    <WorkspaceShell pageTitle="New workspace">
      <Card className="flex max-w-2xl flex-col gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <h2 className="font-headline text-headline-md text-cloud">Create your maker workspace</h2>
          <p className="font-body text-body-md text-muted">
            You can verify your business, add products and set up your first batch next. Nothing is public until a batch is approved and published.
          </p>
        </div>
        <form className="flex flex-col gap-gutter-md" onSubmit={onSubmit} noValidate>
          {!sellerAccess ? (
            <Input
              id="org-invite"
              label="Seller invite code"
              required={inviteRequired}
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
              error={errors.inviteCode}
              hint="Seller sign-up is invite-only during the pilot. Enter the code from your invite email or WhatsApp."
              autoComplete="off"
              spellCheck={false}
              maxLength={32}
            />
          ) : null}
          <Input id="org-name" label="Brand name" required value={displayName} onChange={(e) => setDisplayName(e.target.value)} error={errors.displayName} maxLength={120} />
          <Input
            id="org-slug"
            label="Brand address"
            required
            value={effectiveSlug}
            onChange={(e) => {
              setSlugEdited(true);
              setSlug(slugify(e.target.value));
            }}
            error={errors.slug ?? (availability && availability.slug === effectiveSlug && !availability.available ? 'This address is taken or reserved.' : undefined)}
            hint={slugHint}
          />
          <Select id="org-entity" label="Business type" required value={legalEntityType} onChange={(e) => setLegalEntityType(e.target.value as LegalEntityType)} error={errors.legalEntityType}>
            <option value="">Choose…</option>
            {legalEntityTypeSchema.options.map((option) => (
              <option key={option} value={option}>
                {humaniseEnum(option)}
              </option>
            ))}
          </Select>
          <Select
            id="org-category"
            label="What do you make?"
            required
            value={primaryCategoryId}
            onChange={(e) => setPrimaryCategoryId(e.target.value)}
            error={errors.primaryCategoryId}
            hint={categories.loading ? 'Loading categories…' : undefined}
          >
            <option value="">Choose a category…</option>
            {leafCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
          <Select id="org-state" label="Home state" required value={stateCode} onChange={(e) => setStateCode(e.target.value)} error={errors.stateCode} hint="Where your business is registered. GST-unregistered makers can only ship within this state.">
            <option value="">Choose…</option>
            {INDIAN_STATE_OPTIONS.map((state) => (
              <option key={state.code} value={state.code}>
                {state.name}
              </option>
            ))}
          </Select>
          <fieldset className="flex flex-col gap-gutter-sm rounded-sm border border-slate p-gutter-md">
            <legend className="px-1 font-label text-label-sm text-muted">Optional: helps us size your first batch</legend>
            <Select id="org-audience" label="Roughly how many people follow or buy from you?" value={audience} onChange={(e) => setAudience(e.target.value)}>
              <option value="">Prefer not to say</option>
              {AUDIENCE_BUCKETS.map((bucket) => (
                <option key={bucket} value={bucket}>
                  {bucket}
                </option>
              ))}
            </Select>
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-cloud">Where do you reach them?</span>
              <div className="flex flex-wrap gap-gutter-sm">
                {CHANNELS.map((channel) => (
                  <label key={channel} className="flex items-center gap-gutter-xs font-body text-body-md text-muted">
                    <input
                      type="checkbox"
                      checked={channels.includes(channel)}
                      onChange={(e) => setChannels((current) => (e.target.checked ? [...current, channel] : current.filter((c) => c !== channel)))}
                      className="h-4 w-4 accent-signal-red"
                    />
                    {CHANNEL_LABELS[channel]}
                  </label>
                ))}
              </div>
            </div>
          </fieldset>
          <Notice error={action.error} />
          <div className="flex flex-wrap gap-gutter-sm">
            <Button type="submit" loading={action.pending || redeeming}>
              Create workspace
            </Button>
            <Button variant="ghost" onClick={() => router.push('/workspace')}>
              Cancel
            </Button>
          </div>
        </form>
      </Card>
    </WorkspaceShell>
  );
}

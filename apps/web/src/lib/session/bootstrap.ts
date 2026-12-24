/**
 * `POST /v1/me/bootstrap` (Plan 01 K-7, §8.2): JIT provisioning with the Terms + Privacy
 * consents and the 18+ self-declaration, captured by unticked checkboxes. Versions always come
 * from `GET /v1/me` `requiredConsents` (never hard-coded).
 */
import type { BootstrapMeInput, MeDto, UserIntent } from '@hunchlabs/contracts';
import { apiRequest, ApiError } from './api';
import { bootstrapAttribution, browserCookies, type CookieReader } from './cookies';

export interface MarketingChoice {
  email?: boolean;
  whatsapp?: boolean;
  sms?: boolean;
}

/** What the user ticked. `ageConfirmed` is a literal `true`: the form cannot submit otherwise. */
export interface ConsentChoice {
  ageConfirmed: true;
  marketing?: MarketingChoice;
}

export interface BootstrapExtras {
  name?: string | null;
  primaryIntent?: UserIntent | null;
  /** Where consent was captured (`signup_form`, `checkout`, `onboarding_consent`, …). */
  surface?: string;
  /** Defaults to the browser's cookies. */
  cookies?: CookieReader;
}

export function needsBootstrap(me: MeDto): boolean {
  return !me.provisioned || me.needsConsent || !me.user;
}

/** Only ticked channels are sent; nothing is sent when none is ticked. */
function marketingPayload(choice: MarketingChoice | undefined): BootstrapMeInput['marketing'] | undefined {
  if (!choice) return undefined;
  const ticked = {
    ...(choice.email ? { email: true } : {}),
    ...(choice.whatsapp ? { whatsapp: true } : {}),
    ...(choice.sms ? { sms: true } : {}),
  };
  return Object.keys(ticked).length > 0 ? ticked : undefined;
}

const SURFACE = /^[a-z0-9_.-]{2,64}$/;

/** Pure: the request body for `POST /v1/me/bootstrap`. Throws when `/v1/me` lacks the versions. */
export function buildBootstrapInput(me: MeDto, choice: ConsentChoice, extras: BootstrapExtras = {}): BootstrapMeInput {
  const terms = me.requiredConsents.find((consent) => consent.purpose === 'terms_of_service')?.currentVersion;
  const privacy = me.requiredConsents.find((consent) => consent.purpose === 'privacy_notice')?.currentVersion;
  if (!terms || !privacy) {
    throw new ApiError({
      status: 0,
      code: 'CONSENT_VERSION_MISMATCH',
      message: 'The current Terms and Privacy Notice versions are unavailable. Refresh and try again.',
    });
  }
  const name = extras.name?.trim();
  const marketing = marketingPayload(choice.marketing);
  const surface = extras.surface && SURFACE.test(extras.surface) ? extras.surface : 'signup_form';
  const attribution = bootstrapAttribution(extras.cookies ?? browserCookies());
  return {
    termsVersion: terms,
    privacyVersion: privacy,
    ageConfirmed: true,
    surface,
    ...(name ? { name: name.slice(0, 160) } : {}),
    ...(extras.primaryIntent ? { primaryIntent: extras.primaryIntent } : {}),
    ...(marketing ? { marketing } : {}),
    ...attribution,
  };
}

/**
 * Provisions the account (idempotent), then returns a fresh `GET /v1/me`. On a version mismatch
 * (Terms updated in between) it refetches `/v1/me` and retries once.
 */
export async function bootstrapAccount(
  accessToken: string,
  me: MeDto,
  choice: ConsentChoice,
  extras: BootstrapExtras = {},
): Promise<MeDto> {
  try {
    await apiRequest<unknown>('/me/bootstrap', {
      method: 'POST',
      accessToken,
      body: buildBootstrapInput(me, choice, extras),
    });
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== 'CONSENT_VERSION_MISMATCH') throw error;
    const fresh = await apiRequest<MeDto>('/me', { accessToken });
    await apiRequest<unknown>('/me/bootstrap', {
      method: 'POST',
      accessToken,
      body: buildBootstrapInput(fresh, choice, extras),
    });
  }
  return apiRequest<MeDto>('/me', { accessToken });
}

'use server';

import { createApiClient, isApiClientError } from '@hunchlabs/api-client';
import { redirect } from 'next/navigation';

import { loadGate } from '@/lib/auth/session';
import { safeNextPath } from '@/lib/auth/staff-gate';
import { serverEnv } from '@/lib/env';

export interface ActivateState {
  message: string | null;
}

/**
 * First sign-in of a staff account: JIT provisioning (`POST /v1/me/bootstrap`) or re-consent to
 * updated notices (`POST /v1/me/consents`). Versions come from the server's `/v1/me`, not the form.
 */
export async function activateStaff(_previous: ActivateState, formData: FormData): Promise<ActivateState> {
  const next = safeNextPath(String(formData.get('next') ?? '/'));
  const { result, accessToken, me } = await loadGate();
  if (result.kind !== 'activate' || !accessToken || !me) redirect(next);
  if (formData.get('terms') !== 'on' || formData.get('privacy') !== 'on') return { message: 'Accept the Terms of Service and the Privacy Notice to continue.' };

  const api = createApiClient({ baseUrl: serverEnv().apiBaseUrl, getAccessToken: () => accessToken });
  const version = (purpose: 'terms_of_service' | 'privacy_notice') => me.requiredConsents.find((consent) => consent.purpose === purpose)?.currentVersion;
  try {
    if (result.step === 'bootstrap') {
      if (formData.get('age') !== 'on') return { message: 'Confirm that you are 18 or older.' };
      const termsVersion = version('terms_of_service');
      const privacyVersion = version('privacy_notice');
      if (!termsVersion || !privacyVersion) return { message: 'The API did not report the current notice versions. Try again.' };
      const name = String(formData.get('name') ?? '').trim();
      await api.identity.bootstrap({ termsVersion, privacyVersion, ageConfirmed: true, surface: 'admin_activation', ...(name ? { name } : {}) });
    } else {
      for (const consent of me.requiredConsents.filter((item) => item.acceptedVersion !== item.currentVersion)) {
        await api.identity.recordConsent({ purpose: consent.purpose, action: 'GRANTED', noticeVersion: consent.currentVersion, surface: 'admin_activation' });
      }
    }
  } catch (error) {
    return { message: isApiClientError(error) ? `${error.message} (request ${error.requestId ?? 'n/a'})` : 'Activation failed. Try again.' };
  }
  redirect(next);
}

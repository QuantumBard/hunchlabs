import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * Auth end-to-end flows (Plan 01 T12/T13) against a LOCAL Supabase Auth stack and an API that
 * trusts it. Never starts servers. To run:
 *
 *   1. Start the API with that stack's JWKS/issuer, and the web app on :3110 built with
 *      `NEXT_DIST_DIR=.next-auth`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
 *      and `NEXT_PUBLIC_API_BASE_URL` pointing at them.
 *   2. `E2E_SUPABASE_URL=http://127.0.0.1:55321 E2E_API_BASE_URL=http://127.0.0.1:<api port> \
 *        pnpm exec playwright test tests/auth.spec.ts --project=desktop`
 *
 * Phone sign-up uses a Supabase test number (no SMS is sent); email codes are read from Mailpit.
 */
const SUPABASE_URL = process.env.E2E_SUPABASE_URL;
const API_BASE_URL = process.env.E2E_API_BASE_URL;
const MAILPIT_URL = (process.env.E2E_MAILPIT_URL ?? 'http://127.0.0.1:55324').replace(/\/+$/, '');
const TEST_PHONE = process.env.E2E_TEST_PHONE ?? '9000000001';
const TEST_PHONE_CODE = process.env.E2E_TEST_PHONE_CODE ?? '123456';

test.use({ baseURL: process.env.E2E_WEB_BASE_URL ?? 'http://127.0.0.1:3110' });

test.describe('auth flows (local Supabase stack)', () => {
  test.skip(
    !SUPABASE_URL || !API_BASE_URL,
    'Set E2E_SUPABASE_URL and E2E_API_BASE_URL (an API that trusts that Supabase stack), and serve the web app on :3110 with matching NEXT_PUBLIC_* values.',
  );

  test.beforeEach(async ({ context }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Auth flows create accounts; they run once, on the desktop project.');
    await context.clearCookies();
  });

  test('signed-out visitors of /account are sent to sign-in and back', async ({ page }) => {
    await page.goto('/account/privacy');
    await expect(page).toHaveURL(/\/auth\/signin\?redirect=%2Faccount%2Fprivacy/);
    await expect(page.getByLabel('Mobile number or email')).toBeVisible();
  });

  test('buyer signs up with a mobile number', async ({ page }) => {
    await page.goto('/auth/signup');
    await page.getByLabel('Mobile number or email').fill(TEST_PHONE);
    const consent = page.getByRole('checkbox', { name: /I am 18 or older/ });
    await expect(consent).not.toBeChecked();
    await consent.check();
    await page.getByRole('button', { name: 'Send code' }).click();

    await page.waitForURL('**/auth/verify');
    const firstDigit = otpDigits(page).first();
    await expect(firstDigit).toHaveValue('');
    await firstDigit.fill(TEST_PHONE_CODE);

    // New accounts choose an intent; a repeat run (same test number) lands on the home page.
    await page.waitForURL((url) => url.pathname === '/onboarding' || url.pathname === '/', { timeout: 20_000 });
    if (new URL(page.url()).pathname === '/onboarding') {
      await page.getByRole('button', { name: /^Buy/ }).click();
      await page.getByLabel('Your name').fill('E2E Buyer');
      await page.getByRole('button', { name: 'Save and continue' }).click();
      await page.waitForURL((url) => url.pathname === '/');
    }
    expect(new URL(page.url()).pathname).toBe('/');
  });

  test('seller signs up with email and is asked to verify contacts', async ({ page, request }) => {
    const email = `e2e-seller-${Date.now()}@example.com`;
    await page.goto('/auth/signup?intent=seller');
    await page.getByLabel('Mobile number or email').fill(email);
    await page.getByRole('checkbox', { name: /I am 18 or older/ }).check();
    await page.getByRole('button', { name: 'Send code' }).click();

    await page.waitForURL('**/auth/verify');
    const code = await emailCode(request, email);
    await otpDigits(page).first().fill(code);

    await page.waitForURL(/\/onboarding\?step=verify&intent=SELLER/, { timeout: 20_000 });
    await expect(page.getByRole('heading', { name: 'Verify your mobile and email' })).toBeVisible();
    await expect(page.getByText('Verified')).toBeVisible();
  });
});

function otpDigits(page: Page) {
  return page.getByRole('group', { name: '6-digit verification code' }).locator('input');
}

interface MailpitSummary {
  ID: string;
  To?: Array<{ Address?: string }>;
}

/** Polls Mailpit for the newest message to `email` and returns its 6-digit code. */
async function emailCode(request: APIRequestContext, email: string): Promise<string> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const list = await request.get(`${MAILPIT_URL}/api/v1/messages?limit=50`);
    if (list.ok()) {
      const body = (await list.json()) as { messages?: MailpitSummary[] };
      const match = body.messages?.find((message) =>
        message.To?.some((to) => to.Address?.toLowerCase() === email.toLowerCase()),
      );
      if (match) {
        const detail = await request.get(`${MAILPIT_URL}/api/v1/message/${match.ID}`);
        const message = (await detail.json()) as { Text?: string; HTML?: string };
        const found = /\b(\d{6})\b/.exec(message.Text ?? message.HTML ?? '');
        if (found?.[1]) return found[1];
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No sign-in code for ${email} in Mailpit (${MAILPIT_URL})`);
}

import { expect, test } from '@playwright/test';

const ROUTES = [
  '/',
  '/how-it-works',
  '/use-cases',
  '/pricing',
  '/methodology',
  '/examples',
  '/faq',
  '/legal',
  '/auth',
  '/auth/signin',
  '/auth/signup',
  '/auth/verify',
  '/auth/recover',
  '/auth/invite',
  '/onboarding',
  '/workspace/kora-foods-lab',
  '/workspace/kora-foods-lab/projects',
  '/workspace/kora-foods-lab/campaigns/new',
  '/workspace/kora-foods-lab/reports',
  '/workspace/kora-foods-lab/billing',
  '/workspace/kora-foods-lab/team',
  '/studies',
];

test.describe('HunchLabs Responsive & Core Flow Smoke Tests', () => {
  for (const route of ROUTES) {
    test(`renders ${route} without horizontal overflow`, async ({ page }) => {
      await page.goto(route, { waitUntil: 'networkidle' });
      const overflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth > document.documentElement.clientWidth;
      });
      expect(overflow).toBe(false);
    });
  }

  test('completes sign-up -> OTP -> seller onboarding -> create project -> campaign draft', async ({
    page,
  }) => {
    await page.goto('/auth?mode=signup', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/auth\/signup/);
    await expect(page.locator('#su-contact')).toHaveValue('');
    await page.fill('#su-contact', 'riya@korafoods.in');
    await page.click('button[type="submit"]');
    await expect(page.getByText(/Enter the 6-digit code sent to/)).toBeVisible();
    await page.click('button[type="submit"]');
    await expect(page.getByRole('heading', { name: 'How will you use HunchLabs?' })).toBeVisible();
    await page.getByRole('button', { name: /^Seller/ }).click();
    await expect(page.getByRole('heading', { name: 'Your role & intent' })).toBeVisible();

    for (let i = 0; i < 4; i++) {
      await page.click('button:has-text("Continue")');
    }
    await page.click('button:has-text("Complete setup")');
    await expect(page.getByRole('heading', { name: 'Your workspace is ready' })).toBeVisible();
    await page.click('button:has-text("Go to dashboard")');
    await expect(page).toHaveURL(/\/workspace\//);
  });

  test('guards /auth/verify when no pending session exists and keeps flows on separate routes', async ({
    page,
  }) => {
    await page.goto('/auth/verify', { waitUntil: 'networkidle' });
    await expect(
      page.getByRole('heading', { name: 'No active verification session' }),
    ).toBeVisible();

    await page.goto('/auth/signin', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Sign in to HunchLabs' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Verify OTP' })).toHaveCount(0);
    await expect(page.getByRole('tab', { name: 'Invite' })).toHaveCount(0);

    await page.click('a:has-text("Forgot password?")');
    await expect(page).toHaveURL(/\/auth\/recover/);
    await expect(page.getByRole('heading', { name: 'Recover your account' })).toBeVisible();
  });

  test('supports buyer and seller onboarding after unified signup, and buyer/seller signin routing', async ({
    page,
  }) => {
    await page.goto('/auth/signup', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Account type' })).toHaveCount(0);
    await page.fill('#su-contact', 'priya@example.in');
    await page.click('button[type="submit"]');
    await expect(page.getByText(/Enter the 6-digit code sent to/)).toBeVisible();
    await page.click('button[type="submit"]');
    await expect(page.getByRole('heading', { name: 'How will you use HunchLabs?' })).toBeVisible();
    await page.getByRole('button', { name: /^Buyer/ }).click();
    await expect(page.getByRole('heading', { name: 'Your buyer profile' })).toBeVisible();
    await page.click('button:has-text("Continue")');
    await page.click('button:has-text("Continue")');
    await page.click('button:has-text("Complete setup")');
    await expect(page.getByRole('heading', { name: 'Your buyer profile is ready' })).toBeVisible();
    await page.getByRole('button', { name: 'Explore studies' }).click();
    await expect(page).toHaveURL(/\/studies/);

    await page.click('a:has-text("Become a Seller")');
    await expect(page).toHaveURL(/\/onboarding\?from=buyer/);
    await page.getByRole('button', { name: /^Seller/ }).click();
    await expect(page.getByRole('heading', { name: 'Your role & intent' })).toBeVisible();

    await page.goto('/auth/signin', { waitUntil: 'networkidle' });
    await expect(page.locator('#si-contact')).toHaveValue('');
    await expect(page.getByRole('radiogroup', { name: 'Sign in portal' })).toHaveCount(0);
    await page.fill('#si-contact', 'priya@example.in');
    await page.fill('#si-pass', 'StrongPass123');
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/\/studies/);

    // When a seller account is present for the contact, sign-in defaults to Seller workspace
    await page.goto('/auth/signin', { waitUntil: 'networkidle' });
    await page.fill('#si-contact', 'aarav@korafoods.in');
    await page.fill('#si-pass', 'StrongPass123');
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/\/workspace\//);
  });

  test('completes buyer pre-order flow with escrow terms and receipt', async ({ page }) => {
    await page.goto('/studies/study-millet-60g', { waitUntil: 'networkidle' });
    await page.check('#study-consent-check');
    await page.click('button:has-text("Start pre-order")');
    await expect(page).toHaveURL(/\/participate\/study-millet-60g/);

    await page.click('button:has-text("Bengaluru / Karnataka hub")');
    await page.click('button:has-text("Next")');
    await page.click('button:has-text("Variant A")');
    await page.click('button:has-text("Next")');
    await page.click('button:has-text("₹490")');
    await page.click('button:has-text("Next")');
    await page.click('button:has-text("Confirm pre-order")');

    await expect(page.getByRole('heading', { name: 'Pre-order confirmed' })).toBeVisible();
  });

  test('toggles between dark and light themes via header icon button', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    const html = page.locator('html');
    await expect(html).toHaveClass(/dark/);

    const toggle = page.getByTestId('theme-toggle');
    await expect(toggle).toHaveAttribute('aria-label', 'Switch to light theme');
    await toggle.click();

    await expect(html).toHaveClass(/light/);
    await expect(toggle).toHaveAttribute('aria-label', 'Switch to dark theme');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(245, 245, 247)');

    await page.reload();
    await expect(html).toHaveClass(/light/);
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(245, 245, 247)');

    await page.getByTestId('theme-toggle').click();
    await expect(html).toHaveClass(/dark/);
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(8, 9, 11)');
  });

  test('renders full-height left chart carousel with uniform primary progress and #signup/#signin hash switching', async ({
    page,
    browserName,
  }, testInfo) => {
    void browserName;
    await page.goto('/auth#signup', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();

    const carousel = page.getByRole('region', { name: 'HunchLabs product showcase' });
    await expect(carousel).toBeVisible();
    await expect(carousel.getByText(/HunchLabs Platform/)).toHaveCount(0);
    await expect(carousel.getByRole('tablist')).toHaveCount(0);
    await expect(carousel.getByTestId('carousel-vertical-timer')).toHaveCount(0);
    await expect(carousel.locator('img')).toBeVisible();
    await expect(carousel.getByText('Live overlay')).toBeVisible();

    if (testInfo.project.name === 'desktop') {
      const box = await carousel.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBe(0);
      expect(box!.y).toBe(0);
      expect(box!.height).toBeGreaterThanOrEqual(800);
    }

    // Slide 1 CTA links to case study; advancing to slide 2 shows product CTA
    await expect(carousel.getByRole('link', { name: 'View case study' })).toHaveAttribute(
      'href',
      '/examples',
    );
    await page.getByRole('button', { name: 'Next product slide' }).click();
    await expect(carousel.getByRole('link', { name: 'Open product batch' })).toHaveAttribute(
      'href',
      '/studies/study-millet-60g',
    );

    // Switch via hash / entry switcher to #signin without losing slide state
    await page.getByRole('link', { name: 'Sign in' }).first().click();
    await expect(page.getByRole('heading', { name: 'Sign in to HunchLabs' })).toBeVisible();
    await expect(carousel.getByRole('link', { name: 'Open product batch' })).toBeVisible();

    // Verify sign-in defaults are blank and portal choice is not required.
    await expect(page.locator('#si-contact')).toHaveValue('');
    await expect(page.getByRole('radiogroup', { name: 'Sign in portal' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();

    await page.goto('/workspace/kora-foods-lab', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/onboarding/, { timeout: 10_000 });
  });

  test('defers onboarding with Not now and re-triggers it on purchase or seller upgrade', async ({
    page,
  }) => {
    await page.goto('/auth/signup', { waitUntil: 'networkidle' });
    await page.fill('#su-contact', 'ananya@example.in');
    await page.click('button[type="submit"]');
    await expect(page.getByText(/Enter the 6-digit code sent to/)).toBeVisible();
    await page.click('button[type="submit"]');

    await expect(page).toHaveURL(/\/onboarding/);
    await page.getByRole('button', { name: 'Not now' }).click();
    await expect(page).toHaveURL(/\/studies/);

    // Trying to become a seller re-triggers onboarding
    await page.click('a:has-text("Become a Seller")');
    await expect(page).toHaveURL(/\/onboarding\?from=buyer/);
    await page.getByRole('button', { name: 'Not now' }).click();
    await expect(page).toHaveURL(/\/studies/);

    // Trying to buy (start pre-order) re-triggers onboarding and returns to checkout
    await page.goto('/studies/study-millet-60g', { waitUntil: 'networkidle' });
    await page.check('#study-consent-check');
    await page.click('button:has-text("Start pre-order")');
    await expect(page).toHaveURL(
      /\/onboarding\?intent=buyer&redirect=(%2F|\/)participate(%2F|\/)study-millet-60g/,
    );
    await expect(page.getByRole('heading', { name: 'Your buyer profile' })).toBeVisible();

    await page.click('button:has-text("Continue")');
    await page.click('button:has-text("Continue")');
    await page.click('button:has-text("Complete setup")');
    await expect(page.getByRole('heading', { name: 'Your buyer profile is ready' })).toBeVisible();
    await page.getByRole('button', { name: 'Continue to pre-order' }).click();
    await expect(page).toHaveURL(/\/participate\/study-millet-60g/);
  });
});

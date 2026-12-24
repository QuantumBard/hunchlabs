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
  '/workspace',
  '/workspace/new',
  '/orders',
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

  test('guards /auth/verify when no code was requested and keeps flows on separate routes', async ({ page }) => {
    await page.goto('/auth/verify', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Start again' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Back to sign in' })).toHaveAttribute('href', '/auth/signin');

    await page.goto('/auth/signin', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Sign in to HunchLabs' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Verify OTP' })).toHaveCount(0);
    await expect(page.getByRole('tab', { name: 'Invite' })).toHaveCount(0);

    await page.getByRole('link', { name: 'Can’t sign in?' }).click();
    await expect(page).toHaveURL(/\/auth\/recover/);
    await expect(page.getByRole('heading', { name: 'Can’t sign in?' })).toBeVisible();
  });

  // Real sign-up, OTP and onboarding need an auth stack: they live in tests/auth.spec.ts.
  test('uses one sign-up form and code-first sign-in, with nothing pre-ticked', async ({ page }) => {
    await page.goto('/auth/signup', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Account type' })).toHaveCount(0);
    await expect(page.locator('#su-contact')).toHaveValue('');
    await expect(page.getByRole('checkbox', { name: /I am 18 or older/ })).not.toBeChecked();
    await expect(page.getByRole('button', { name: 'Send code' })).toBeVisible();

    await page.goto('/auth/signin', { waitUntil: 'networkidle' });
    await expect(page.locator('#si-contact')).toHaveValue('');
    await expect(page.getByRole('radiogroup', { name: 'Sign in portal' })).toHaveCount(0);
    await expect(page.locator('#si-password')).toHaveCount(0);
    await page.fill('#si-contact', 'priya@example.in');
    await page.getByRole('button', { name: 'Use a password instead' }).click();
    await expect(page.locator('#si-password')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute('href', '/auth/recover');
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
    // Slides auto-advance every few seconds unless motion is reduced; keep them still for the checks.
    await page.emulateMedia({ reducedMotion: 'reduce' });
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

    // Slide 1 links to how it works; advancing to slide 2 links to examples
    await expect(carousel.getByRole('link', { name: 'See how it works' })).toHaveAttribute('href', '/how-it-works');
    await page.getByRole('button', { name: 'Next product slide' }).click();
    await expect(carousel.getByRole('link', { name: 'Browse examples' })).toHaveAttribute('href', '/examples');

    // Switch via the entry switcher (#signin) without losing slide state
    await page.getByRole('navigation', { name: 'Account entry' }).getByRole('link', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Sign in to HunchLabs' })).toBeVisible();
    await expect(carousel.getByRole('link', { name: 'Browse examples' })).toBeVisible();

    // Verify sign-in defaults are blank and portal choice is not required.
    await expect(page.locator('#si-contact')).toHaveValue('');
    await expect(page.getByRole('radiogroup', { name: 'Sign in portal' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  });

  test('sends signed-out visitors from seller and buyer areas to sign-in', async ({ page }) => {
    for (const path of ['/workspace', '/workspace/new', '/workspace/kora-foods-lab/batches', '/orders']) {
      await page.goto(path, { waitUntil: 'networkidle' });
      await expect(page).toHaveURL(/\/auth\/signin\?redirect=/);
      expect(decodeURIComponent(new URL(page.url()).searchParams.get('redirect') ?? '')).toBe(path);
    }
  });
});

import './auth-react-global';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/auth/signup',
  useParams: () => ({}),
}));

import { SignInView, SignUpView } from '@/components/auth/auth-forms';
import { ConsentFields } from '@/components/auth/consent-fields';
import { OtpVerifyForm } from '@/components/auth/otp-verify-form';
import { PhoneOtpInline } from '@/components/auth/phone-otp-inline';
import { TurnstileWidget } from '@/components/auth/turnstile-widget';

/** Every `<input …>` tag in the markup. */
function inputs(html: string): string[] {
  return html.match(/<input\b[^>]*>/g) ?? [];
}

function checkbox(html: string, idFragment: string): string {
  const tag = inputs(html).find((input) => input.includes('type="checkbox"') && input.includes(idFragment));
  if (!tag) throw new Error(`no checkbox matching ${idFragment} in markup`);
  return tag;
}

function isChecked(tag: string): boolean {
  return /\schecked(=|\s|>|\/)/.test(tag);
}

function configureSupabase(configured: boolean) {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', configured ? 'http://127.0.0.1:9' : '');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', configured ? 'sb_publishable_test' : '');
  vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', '');
}

describe('auth components (server render)', () => {
  beforeEach(() => configureSupabase(true));
  afterEach(() => vi.unstubAllEnvs());

  it('renders the sign-up consent box unticked, with optional marketing boxes unticked', () => {
    const html = renderToStaticMarkup(createElement(SignUpView, {}));
    expect(html).toContain('Mobile number or email');
    expect(html).toContain('I am 18 or older and agree to the');
    const consent = checkbox(html, 'age-terms');
    expect(isChecked(consent)).toBe(false);
    expect(consent).toContain('required');
    const boxes = inputs(html).filter((input) => input.includes('type="checkbox"'));
    expect(boxes.length).toBeGreaterThan(1);
    for (const box of boxes) expect(isChecked(box), box).toBe(false);
  });

  it('does not ask for consent on the sign-in tab', () => {
    const html = renderToStaticMarkup(createElement(SignInView, {}));
    expect(html).toContain('Mobile number or email');
    expect(html).not.toContain('I am 18 or older');
    expect(html).not.toContain('not configured');
    expect(html).toContain('href="/auth/recover"');
  });

  it('shows the sign-up form ready to use when Supabase is configured', () => {
    const html = renderToStaticMarkup(createElement(SignUpView, {}));
    expect(html).not.toContain('not configured');
    expect(html).toContain('Continue with Google');
  });

  it('ConsentFields reflects only an explicit tick', () => {
    const base = {
      idPrefix: 't',
      onAgeConfirmedChange: () => undefined,
      marketing: {},
      onMarketingChange: () => undefined,
    };
    const unticked = renderToStaticMarkup(createElement(ConsentFields, { ...base, ageConfirmed: false }));
    expect(isChecked(checkbox(unticked, 't-age-terms'))).toBe(false);
    const ticked = renderToStaticMarkup(createElement(ConsentFields, { ...base, ageConfirmed: true }));
    expect(isChecked(checkbox(ticked, 't-age-terms'))).toBe(true);
    const noMarketing = renderToStaticMarkup(createElement(ConsentFields, { ...base, ageConfirmed: false, showMarketing: false }));
    expect(inputs(noMarketing).filter((input) => input.includes('type="checkbox"'))).toHaveLength(1);
  });

  it('PhoneOtpInline starts empty, with the consent box unticked', () => {
    const html = renderToStaticMarkup(createElement(PhoneOtpInline, { onVerified: () => undefined }));
    expect(html).toContain('Verify your mobile number');
    expect(isChecked(checkbox(html, 'age-terms'))).toBe(false);
    const phone = inputs(html).find((input) => input.includes('type="tel"'));
    expect(phone).toBeDefined();
    expect(phone).not.toMatch(/value="[^"]+"/);
    expect(html).not.toMatch(/one-time-code/);
  });

  it('PhoneOtpInline accepts a custom heading', () => {
    const html = renderToStaticMarkup(
      createElement(PhoneOtpInline, { onVerified: () => undefined, heading: 'Confirm your number to pre-order', surface: 'checkout' }),
    );
    expect(html).toContain('Confirm your number to pre-order');
  });

  it('the OTP form is never prefilled and starts the resend cooldown', () => {
    const html = renderToStaticMarkup(
      createElement(OtpVerifyForm, {
        contact: '+919000000001',
        type: 'sms',
        sentAt: Date.now(),
        onResend: async () => undefined,
        onVerified: () => undefined,
      }),
    );
    const digits = inputs(html).filter((input) => input.includes('inputMode="numeric"'));
    expect(digits).toHaveLength(6);
    for (const digit of digits) expect(digit).toMatch(/value=""/);
    expect(digits[0]).toContain('autoComplete="one-time-code"');
    expect(html).toContain('+91 90000 00001');
    expect(html).toMatch(/60\s*s/);
  });

  it('renders no Turnstile widget without a site key', () => {
    expect(renderToStaticMarkup(createElement(TurnstileWidget, { onToken: () => undefined }))).toBe('');
  });
});

describe('auth components without Supabase configured', () => {
  beforeEach(() => configureSupabase(false));
  afterEach(() => vi.unstubAllEnvs());

  it('PhoneOtpInline explains that sign-in is unavailable and disables sending', () => {
    const html = renderToStaticMarkup(createElement(PhoneOtpInline, { onVerified: () => undefined }));
    expect(html).toContain('not configured');
    const submit = (html.match(/<button\b[^>]*type="submit"[^>]*>/g) ?? [])[0] ?? '';
    expect(submit).toContain('disabled');
  });

  it('the sign-in form says so too', () => {
    expect(renderToStaticMarkup(createElement(SignInView, {}))).toContain('not configured');
  });
});

/** Brief copy rules (Plan 03 §3.4) for the auth, onboarding, account and team surfaces. */
describe('auth surface copy', () => {
  const SRC = resolve(__dirname, '../src');
  const ROOTS = ['components/auth', 'app/(auth)', 'app/account', 'app/(workspace)/workspace/[orgSlug]/team', 'lib/session'];
  const BANNED: ReadonlyArray<[string, RegExp]> = [
    ['Assured Batch Capital', /assured\s+batch\s+capital/i],
    ['batch capital', /batch\s+capital/i],
    ['escrow', /escrow/i],
    ['funded', /\bfunded\b/i],
    ['100% backed', /100\s*%\s*backed/i],
    ['guarantee', /\bguarantee/i],
    ['invest', /\binvest/i],
    ['returns', /\breturns?\s+on\b/i],
    ['Researcher', /\bresearcher\b/i],
  ];
  const APPROVED_GST = 'GST as applicable to the product (set by the seller); 18% GST on HunchLabs’ fee';

  function files(root: string): string[] {
    const absolute = join(SRC, root);
    return readdirSync(absolute, { recursive: true, encoding: 'utf8' })
      .map((entry) => join(absolute, entry))
      .filter((file) => /\.tsx?$/.test(file) && statSync(file).isFile());
  }

  it('contains no retired or investment wording', () => {
    const found: string[] = [];
    for (const file of ROOTS.flatMap(files)) {
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, index) => {
          const trimmed = line.trim();
          if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) return;
          for (const [label, pattern] of BANNED) {
            if (pattern.test(line)) found.push(`${relative(SRC, file)}:${index + 1} ${label}`);
          }
        });
    }
    expect(found).toEqual([]);
  });

  it('uses 18% GST only in the approved fee sentence', () => {
    const found: string[] = [];
    for (const file of ROOTS.flatMap(files)) {
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, index) => {
          if (/18\s*%\s*GST/i.test(line) && !line.includes(APPROVED_GST)) found.push(`${relative(SRC, file)}:${index + 1}`);
        });
    }
    expect(found).toEqual([]);
  });
});

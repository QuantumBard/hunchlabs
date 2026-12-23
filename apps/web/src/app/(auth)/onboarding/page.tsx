'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Check, ShoppingBag, Store } from 'lucide-react';
import {
  Badge,
  BrandMark,
  Button,
  Card,
  Input,
  Select,
  StepperBar,
  ThemeToggle,
} from '@hunchlabs/ui';
import { useWorkspace } from '@/hooks/use-workspace';

const ONBOARDING_STEPS = [
  { id: 'role', label: 'Role' },
  { id: 'org', label: 'Org' },
  { id: 'category', label: 'Category' },
  { id: 'stage', label: 'Stage' },
  { id: 'goal', label: 'Goal' },
];

const BUYER_ONBOARDING_STEPS = [
  { id: 'profile', label: 'Profile' },
  { id: 'interests', label: 'Interests' },
  { id: 'preferences', label: 'Preferences' },
];

const CATEGORIES = [
  'Food & snacks',
  'Beauty & personal care',
  'Fashion & apparel',
  'Home & lifestyle',
  'Hardware & Smart Kits',
  'Wholesale & B2B',
];

const STAGES = [
  'First batch planning',
  'Sample ready for pre-orders',
  'Active D2C seller',
  'Scaling wholesale lots',
];

const GOALS = [
  'Set pre-order value',
  'Lock Assured Batch Capital',
  'Whole-order dispatch setup',
  'Carton & MOQ pricing',
  'Regional hub allocation',
  'Escrow & GST readiness',
];

function OnboardingContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const fromBuyer = searchParams.get('from') === 'buyer';
  const intentParam = searchParams.get('intent');
  const rawRedirect = searchParams.get('redirect');
  const safeRedirect =
    rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
      ? rawRedirect
      : null;
  const { snapshot, completeOnboarding, completeBuyerOnboarding, deferOnboarding, switchAccountType } =
    useWorkspace();

  const [accountType, setAccountType] = useState<'buyer' | 'seller' | null>(() =>
    intentParam === 'buyer' ? 'buyer' : intentParam === 'seller' ? 'seller' : null,
  );
  const [stepIndex, setStepIndex] = useState(0);
  const [completed, setCompleted] = useState(false);
  const [savedLabel, setSavedLabel] = useState('Autosaved');

  const [founderName, setFounderName] = useState(snapshot.session.name || 'Aarav Mehta');
  const [roleChoice, setRoleChoice] = useState('Seller / Brand Owner');
  const [orgName, setOrgName] = useState('Kora Foods Lab');
  const [orgType, setOrgType] = useState<'D2C_BRAND' | 'STARTUP' | 'AGENCY' | 'INDIVIDUAL'>(
    'D2C_BRAND',
  );
  const [city, setCity] = useState('Bengaluru');
  const [stateName, setStateName] = useState('Karnataka');
  const [category, setCategory] = useState('Food & snacks');
  const [stage, setStage] = useState('Sample ready for pre-orders');
  const [goal, setGoal] = useState('Lock Assured Batch Capital');
  const [buyerInterests, setBuyerInterests] = useState<string[]>(['Food & snacks']);
  const [buyerPreference, setBuyerPreference] = useState('Discover new products');

  const steps = accountType === 'buyer' ? BUYER_ONBOARDING_STEPS : ONBOARDING_STEPS;

  function touchAutosave() {
    setSavedLabel('Saving...');
    window.setTimeout(() => setSavedLabel('Autosaved'), 200);
  }

  function handleNotNow() {
    deferOnboarding();
    router.push('/studies');
  }

  function handleNext() {
    if (stepIndex < steps.length - 1) {
      setStepIndex((i) => i + 1);
      touchAutosave();
      return;
    }
    if (accountType === 'seller') {
      completeOnboarding({ name: founderName, orgName, orgType });
    } else {
      completeBuyerOnboarding({ name: founderName });
    }
    setCompleted(true);
  }

  return (
    <div className="min-h-screen flex flex-col justify-between bg-obsidian text-cloud">
      <header className="border-b border-slate bg-carbon/60 px-gutter-md md:px-gutter-xl py-gutter-md">
        <div className="max-w-3xl mx-auto flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-md">
            <Link href="/">
              <BrandMark label="HunchLabs Setup" />
            </Link>
            <div className="flex items-center gap-gutter-sm">
              <span className="font-label text-label-sm text-muted">{savedLabel}</span>
              <ThemeToggle compact />
            </div>
          </div>
          {!completed && accountType ? (
            <StepperBar
              steps={steps}
              activeIndex={stepIndex}
              onSelectStep={(idx) => setStepIndex(idx)}
            />
          ) : null}
        </div>
      </header>

      <main className="flex-1 px-gutter-md md:px-gutter-xl py-gutter-xl flex items-start justify-center">
        <Card
          variant="elevated"
          redEdge
          className="w-full max-w-2xl p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-lg"
        >
          {completed ? (
            <div className="flex flex-col items-start gap-gutter-md">
              <span className="w-12 h-12 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center">
                <Check className="w-6 h-6" aria-hidden="true" />
              </span>
              <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-cloud">
                {accountType === 'buyer'
                  ? 'Your buyer profile is ready'
                  : 'Your workspace is ready'}
              </h1>
              {accountType === 'buyer' ? (
                <>
                  <p className="font-body text-body-lg text-muted">
                    Your interests are set. Explore research studies and escrow-backed pre-orders.
                  </p>
                  <div className="flex flex-wrap items-center gap-gutter-md pt-gutter-sm">
                    {safeRedirect ? (
                      <>
                        <Button onClick={() => router.push(safeRedirect)}>
                          Continue to pre-order
                        </Button>
                        <Button variant="ghost" onClick={() => router.push('/studies')}>
                          Explore studies
                        </Button>
                      </>
                    ) : (
                      <Button onClick={() => router.push('/studies')}>Explore studies</Button>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <p className="font-body text-body-lg text-muted">
                    We configured <strong className="text-cloud">{orgName}</strong> ({city},{' '}
                    {stateName}) for <strong className="text-cloud">{category}</strong> pre-order
                    batches and whole-order dispatch. You can invite teammates anytime from Team
                    settings.
                  </p>
                  <div className="flex flex-wrap items-center gap-gutter-md pt-gutter-sm">
                    <Button onClick={() => router.push('/workspace')}>Go to dashboard</Button>
                    <Button
                      variant="secondary"
                      onClick={() => router.push('/workspace/kora-foods-lab/campaigns/new')}
                    >
                      Set up first pre-order batch
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => {
                        switchAccountType('BUYER');
                        router.push('/studies');
                      }}
                    >
                      Use Buyer account
                    </Button>
                  </div>
                </>
              )}
            </div>
          ) : !accountType ? (
            <section className="flex flex-col gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                {fromBuyer ? <Badge tone="primary">Add another account type</Badge> : null}
                <h1 className="font-headline text-headline-md text-cloud">
                  How will you use HunchLabs?
                </h1>
                <p className="font-body text-body-md text-muted">
                  Choose a path to personalize your account. You can add the other account type
                  later.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => {
                    setAccountType('buyer');
                    setStepIndex(0);
                  }}
                  className="text-left rounded-md border border-slate bg-obsidian p-gutter-md hover:border-accent-red focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red"
                >
                  <ShoppingBag
                    className="w-5 h-5 text-accent-red mb-gutter-sm"
                    aria-hidden="true"
                  />
                  <span className="font-title text-title-md text-cloud block">Buyer</span>
                  <span className="font-body text-body-sm text-muted">
                    Discover products and place protected pre-orders.
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAccountType('seller');
                    setStepIndex(0);
                  }}
                  className="text-left rounded-md border border-slate bg-obsidian p-gutter-md hover:border-accent-red focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red"
                >
                  <Store className="w-5 h-5 text-accent-red mb-gutter-sm" aria-hidden="true" />
                  <span className="font-title text-title-md text-cloud block">Seller</span>
                  <span className="font-body text-body-sm text-muted">
                    Plan your first batch, pricing, and dispatch.
                  </span>
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-t border-slate pt-gutter-md">
                <p className="font-body text-body-sm text-muted">
                  You can browse open pre-orders now. Onboarding will return when you buy or become
                  a seller.
                </p>
                <Button variant="ghost" onClick={handleNotNow}>
                  Not now
                </Button>
              </div>
            </section>
          ) : (
            <>
              {accountType === 'seller' && stepIndex === 0 ? (
                <section className="flex flex-col gap-gutter-md">
                  <div className="flex flex-col gap-gutter-xs">
                    <div className="flex flex-wrap items-center gap-gutter-sm">
                      <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
                        Step 1 of 5
                      </span>
                      {fromBuyer ? <Badge tone="primary">Buyer → Seller upgrade</Badge> : null}
                    </div>
                    <h1 className="font-headline text-headline-md text-cloud">
                      Your role &amp; intent
                    </h1>
                    <p className="font-body text-body-md text-muted">
                      Helps us tailor pre-order value calculators, Batch Capital rules, and
                      whole-order dispatch templates to your workflow.
                    </p>
                  </div>
                  <Input
                    id="ob-name"
                    label="Seller or lead name"
                    required
                    value={founderName}
                    onChange={(e) => {
                      setFounderName(e.target.value);
                      touchAutosave();
                    }}
                  />
                  <div
                    className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md"
                    role="radiogroup"
                    aria-label="Select your role"
                  >
                    {[
                      {
                        title: 'Seller / Brand Owner',
                        desc: 'Setting pre-order value & Batch Capital for first batch',
                      },
                      {
                        title: 'Operations / Supply Lead',
                        desc: 'Managing whole-order cartons, zones & dispatch',
                      },
                    ].map((opt) => (
                      <button
                        key={opt.title}
                        type="button"
                        onClick={() => {
                          setRoleChoice(opt.title);
                          touchAutosave();
                        }}
                        className={`text-left rounded-md bg-obsidian border p-gutter-md ${
                          roleChoice === opt.title
                            ? 'border-accent-red'
                            : 'border-slate hover:border-muted'
                        }`}
                      >
                        <span className="font-title text-title-md text-cloud block">
                          {opt.title}
                        </span>
                        <span className="font-body text-body-md text-muted">{opt.desc}</span>
                      </button>
                    ))}
                  </div>
                </section>
              ) : null}

              {accountType === 'buyer' && stepIndex === 0 ? (
                <section className="flex flex-col gap-gutter-md">
                  <div className="flex flex-col gap-gutter-xs">
                    <div className="flex flex-wrap items-center gap-gutter-sm">
                      <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
                        Step 1 of 3
                      </span>
                      {intentParam === 'buyer' ? (
                        <Badge tone="primary">Required before pre-order</Badge>
                      ) : null}
                    </div>
                    <h1 className="font-headline text-headline-md text-cloud">
                      Your buyer profile
                    </h1>
                    <p className="font-body text-body-md text-muted">
                      Tell us where you are so we can show relevant product drops.
                    </p>
                  </div>
                  <Input
                    id="buyer-name"
                    label="Your name"
                    required
                    value={founderName}
                    onChange={(e) => setFounderName(e.target.value)}
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                    <Input
                      id="buyer-city"
                      label="City"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                    />
                    <Input
                      id="buyer-state"
                      label="State"
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                    />
                  </div>
                </section>
              ) : null}

              {accountType === 'buyer' && stepIndex === 1 ? (
                <section className="flex flex-col gap-gutter-md">
                  <div className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
                      Step 2 of 3
                    </span>
                    <h1 className="font-headline text-headline-md text-cloud">
                      What are you interested in?
                    </h1>
                    <p className="font-body text-body-md text-muted">
                      Choose one or more categories for product drops and research studies.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                    {CATEGORIES.map((item) => {
                      const selected = buyerInterests.includes(item);
                      return (
                        <button
                          key={item}
                          type="button"
                          aria-pressed={selected}
                          onClick={() =>
                            setBuyerInterests((current) =>
                              selected
                                ? current.filter((value) => value !== item)
                                : [...current, item],
                            )
                          }
                          className={`text-left rounded-md bg-obsidian border p-gutter-md font-title text-title-md text-cloud ${selected ? 'border-accent-red' : 'border-slate hover:border-muted'}`}
                        >
                          {item}
                        </button>
                      );
                    })}
                  </div>
                </section>
              ) : null}

              {accountType === 'buyer' && stepIndex === 2 ? (
                <section className="flex flex-col gap-gutter-md">
                  <div className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
                      Step 3 of 3
                    </span>
                    <h1 className="font-headline text-headline-md text-cloud">
                      What brings you here?
                    </h1>
                    <p className="font-body text-body-md text-muted">
                      Choose what you would like to do first.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                    {[
                      'Discover new products',
                      'Join research studies',
                      'Pre-order a first batch',
                      'Support emerging brands',
                    ].map((item) => (
                      <button
                        key={item}
                        type="button"
                        aria-pressed={buyerPreference === item}
                        onClick={() => setBuyerPreference(item)}
                        className={`text-left rounded-md bg-obsidian border p-gutter-md font-title text-title-md text-cloud ${buyerPreference === item ? 'border-accent-red' : 'border-slate hover:border-muted'}`}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </section>
              ) : null}

              {accountType === 'seller' && stepIndex === 1 ? (
                <section className="flex flex-col gap-gutter-md">
                  <div className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
                      Step 2 of 5
                    </span>
                    <h1 className="font-headline text-headline-md text-cloud">
                      Organisation details
                    </h1>
                    <p className="font-body text-body-md text-muted">
                      Used to set up your workspace and INR defaults.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                    <Input
                      id="ob-org"
                      label="Organisation name"
                      required
                      value={orgName}
                      onChange={(e) => {
                        setOrgName(e.target.value);
                        touchAutosave();
                      }}
                    />
                    <Select
                      id="ob-type"
                      label="Organisation type"
                      value={orgType}
                      onChange={(e) => {
                        setOrgType(
                          e.target.value as 'D2C_BRAND' | 'STARTUP' | 'AGENCY' | 'INDIVIDUAL',
                        );
                        touchAutosave();
                      }}
                    >
                      <option value="D2C_BRAND">D2C Seller / Brand</option>
                      <option value="STARTUP">Hardware / Maker Studio</option>
                      <option value="AGENCY">Wholesale / Co-packing Partner</option>
                      <option value="INDIVIDUAL">Independent First-Batch Seller</option>
                    </Select>
                    <Input
                      id="ob-city"
                      label="City"
                      value={city}
                      onChange={(e) => {
                        setCity(e.target.value);
                        touchAutosave();
                      }}
                    />
                    <Input
                      id="ob-state"
                      label="State"
                      value={stateName}
                      onChange={(e) => {
                        setStateName(e.target.value);
                        touchAutosave();
                      }}
                    />
                  </div>
                </section>
              ) : null}

              {accountType === 'seller' && stepIndex === 2 ? (
                <section className="flex flex-col gap-gutter-md">
                  <div className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
                      Step 3 of 5
                    </span>
                    <h1 className="font-headline text-headline-md text-cloud">
                      Primary product category
                    </h1>
                    <p className="font-body text-body-md text-muted">
                      Preloads relevant carton sizes, Batch Capital defaults, and dispatch zones.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                    {CATEGORIES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => {
                          setCategory(c);
                          touchAutosave();
                        }}
                        className={`text-left rounded-md bg-obsidian border p-gutter-md font-title text-title-md text-cloud ${
                          category === c ? 'border-accent-red' : 'border-slate hover:border-muted'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </section>
              ) : null}

              {accountType === 'seller' && stepIndex === 3 ? (
                <section className="flex flex-col gap-gutter-md">
                  <div className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
                      Step 4 of 5
                    </span>
                    <h1 className="font-headline text-headline-md text-cloud">
                      Current batch stage
                    </h1>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                    {STAGES.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          setStage(s);
                          touchAutosave();
                        }}
                        className={`text-left rounded-md bg-obsidian border p-gutter-md font-title text-title-md text-cloud ${
                          stage === s ? 'border-accent-red' : 'border-slate hover:border-muted'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </section>
              ) : null}

              {accountType === 'seller' && stepIndex === 4 ? (
                <section className="flex flex-col gap-gutter-md">
                  <div className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
                      Step 5 of 5
                    </span>
                    <h1 className="font-headline text-headline-md text-cloud">
                      Primary pre-order goal
                    </h1>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                    {GOALS.map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => {
                          setGoal(g);
                          touchAutosave();
                        }}
                        className={`text-left rounded-md bg-obsidian border p-gutter-md font-title text-title-md text-cloud ${
                          goal === g ? 'border-accent-red' : 'border-slate hover:border-muted'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </section>
              ) : null}

              <div className="flex items-center justify-between gap-gutter-md border-t border-slate pt-gutter-md">
                <Button
                  variant="secondary"
                  disabled={stepIndex === 0}
                  onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                >
                  Back
                </Button>
                <div className="flex items-center gap-gutter-sm">
                  <Button variant="ghost" onClick={handleNotNow}>
                    Not now
                  </Button>
                  <Button onClick={handleNext}>
                    {stepIndex === steps.length - 1 ? 'Complete setup' : 'Continue'}
                  </Button>
                </div>
              </div>
            </>
          )}
        </Card>
      </main>
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-obsidian text-cloud flex items-center justify-center font-body text-body-md">
          Loading setup...
        </div>
      }
    >
      <OnboardingContent />
    </Suspense>
  );
}

'use client';

import { useState } from 'react';
import {
  Badge,
  Button,
  Card,
  CheckboxField,
  Input,
  Modal,
  OtpInput,
  StatePanel,
  StepperBar,
  Tabs,
  ToastBanner,
} from '@hunchlabs/ui';

const SWATCHES = [
  { name: 'Obsidian', token: 'bg-obsidian border border-slate', desc: 'Primary canvas (#08090B)' },
  { name: 'Carbon', token: 'bg-carbon border border-slate', desc: 'Elevated surface (#121418)' },
  { name: 'Slate', token: 'bg-slate', desc: 'Dividers & borders (#2A2F36)' },
  { name: 'Signal Primary', token: 'bg-dark-primary', desc: 'AA CTA fill (#C62828)' },
  { name: 'Accent Red', token: 'bg-accent-red', desc: 'Highlights & focus (#FF6B6B)' },
  { name: 'Cloud', token: 'bg-cloud', desc: 'Primary light text (#F5F5F7)' },
] as const;

/** Internal component showcase (noindex). Uses local state only, no workspace context. */
export function DesignSystemShowcase() {
  const [toast, setToast] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [otp, setOtp] = useState('482910');
  const [tab, setTab] = useState<'grid' | 'table'>('grid');
  const notify = (message: string) => setToast(message);

  return (
    <>
      <div className="max-w-[1280px] mx-auto px-gutter-md md:px-gutter-xl py-section-sm flex flex-col gap-gutter-xl">
        <section className="border-b border-slate pb-gutter-lg flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">Internal · v1.0</span>
          <h1 className="font-headline text-title-lg md:text-headline-lg text-cloud">Obsidian + Signal Red design system</h1>
          <p className="font-body text-body-md text-muted max-w-prose">
            Semantic tokens, accessible UI primitives, progress meters and interaction rules shared across the HunchLabs
            site, seller workspace, buyer pages and internal tools.
          </p>
        </section>

        <section className="flex flex-col gap-gutter-lg">
          <h2 className="font-title text-title-lg text-cloud">1. Foundation tokens</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-gutter-sm">
            {SWATCHES.map((swatch) => (
              <div key={swatch.name} className="rounded-md bg-carbon border border-slate p-gutter-md flex flex-col gap-gutter-xs">
                <div className={`h-10 rounded-sm ${swatch.token}`} />
                <span className="font-title text-title-md text-cloud">{swatch.name}</span>
                <span className="font-label text-label-sm text-muted">{swatch.desc}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
          <Card className="flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-md text-cloud">2. Buttons, badges &amp; stepper (44px touch targets)</h2>
            <div className="flex flex-wrap gap-gutter-sm">
              <Button variant="primary" size="sm" onClick={() => notify('Primary button clicked')}>
                Primary action
              </Button>
              <Button variant="secondary" size="sm" onClick={() => notify('Secondary button clicked')}>
                Secondary
              </Button>
              <Button variant="ghost" size="sm" onClick={() => notify('Ghost button clicked')}>
                Quiet
              </Button>
              <Button variant="destructive" size="sm" onClick={() => setModalOpen(true)}>
                Destructive
              </Button>
              <Button variant="secondary" size="sm" disabled>
                Disabled
              </Button>
            </div>
            <div className="flex flex-wrap gap-gutter-xs">
              <Badge tone="success">Success · Verified</Badge>
              <Badge tone="warning">Warning · Needs review</Badge>
              <Badge tone="error">Error · Action needed</Badge>
              <Badge tone="neutral">Info · Draft v2.1</Badge>
            </div>
            <Tabs
              ariaLabel="View switch"
              value={tab}
              onChange={setTab}
              items={[
                { id: 'grid', label: 'Grid' },
                { id: 'table', label: 'Table' },
              ]}
            />
            <StepperBar
              activeIndex={2}
              steps={[
                { id: '1', label: 'Batch goal' },
                { id: '2', label: 'Pack tiers' },
                { id: '3', label: 'Delivery zones' },
                { id: '4', label: 'Review' },
              ]}
            />
          </Card>

          <Card className="flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-md text-cloud">3. Form controls &amp; OTP</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
              <Input id="ds-ok" label="Valid field" defaultValue="Example Millet Kitchen" />
              <Input id="ds-err" label="Error state" defaultValue="invalid-gstin" error="Enter a valid 15-character GSTIN." />
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-cloud">6-digit OTP input</span>
              <OtpInput value={otp} onChange={setOtp} />
            </div>
            <CheckboxField id="ds-consent" label="Consent checkbox (44px touch area, never pre-ticked)" />
          </Card>
        </section>

        <section className="flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <h2 className="font-title text-title-lg text-cloud">4. Overlays &amp; system states</h2>
            <div className="flex gap-gutter-sm">
              <Button size="sm" onClick={() => setModalOpen(true)}>
                Open accessible modal
              </Button>
              <Button variant="secondary" size="sm" onClick={() => notify('Design token update saved.')}>
                Trigger toast
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            <StatePanel
              kind="error"
              title="Payout estimate unavailable"
              description="The payout estimate timed out. Your batch settings are saved; please retry."
              requestId="req_8f92a1c4"
              actionLabel="Retry"
              onAction={() => notify('Retrying the estimate...')}
            />
            <StatePanel
              kind="permission"
              title="Owner or Admin role required"
              description="Your current role (Operations) can't approve payouts or export buyer addresses."
              actionLabel="Request access"
              onAction={() => notify('Access request sent to the Owner.')}
            />
          </div>
        </section>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Confirm action"
        description="Press Escape or click Cancel to dismiss this dialog safely."
      >
        <div className="flex justify-end gap-gutter-sm">
          <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setModalOpen(false);
              notify('Action confirmed.');
            }}
          >
            Confirm
          </Button>
        </div>
      </Modal>

      <ToastBanner message={toast} onDismiss={() => setToast(null)} />
    </>
  );
}

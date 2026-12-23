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
} from '@hunchlabs/ui';
import { MarketingShell } from '@/components/marketing-shell';
import { useWorkspace } from '@/hooks/use-workspace';

const SWATCHES = [
  { name: 'Obsidian', token: 'bg-obsidian border border-slate', desc: 'Primary canvas (#08090B)' },
  { name: 'Carbon', token: 'bg-carbon border border-slate', desc: 'Elevated surface (#121418)' },
  { name: 'Slate', token: 'bg-slate', desc: 'Dividers & borders (#2A2F36)' },
  { name: 'Signal Primary', token: 'bg-dark-primary', desc: 'AA CTA fill (#C62828)' },
  { name: 'Accent Red', token: 'bg-accent-red', desc: 'Highlights & focus (#FF6B6B)' },
  { name: 'Cloud', token: 'bg-cloud', desc: 'Primary light text (#F5F5F7)' },
];

export default function DesignSystemPage() {
  const { notify } = useWorkspace();
  const [modalOpen, setModalOpen] = useState(false);
  const [otp, setOtp] = useState('482910');
  const [tab, setTab] = useState<'grid' | 'table'>('grid');

  return (
    <MarketingShell>
      <div className="max-w-[1280px] mx-auto px-gutter-md md:px-gutter-xl py-section-sm flex flex-col gap-gutter-xl">
        {/* Intro */}
        <section className="border-b border-slate pb-gutter-lg grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-center">
          <div className="lg:col-span-7 flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
              Canonical System · v1.0
            </span>
            <h1 className="font-headline text-title-lg md:text-headline-lg text-cloud">
              Obsidian + Signal Red Design System
            </h1>
            <p className="font-body text-body-md text-muted max-w-prose">
              Canonical semantic tokens, accessible UI primitives, batch progress meters, and
              interaction rules shared across HunchLabs marketing, seller workspace, buyer pre-order
              portal, and internal operations.
            </p>
          </div>
          <div className="lg:col-span-5 rounded-md bg-gradient-to-b from-carbon to-obsidian border border-slate red-edge-top shadow-[0_20px_48px_-14px_rgba(0,0,0,0.9)] overflow-hidden grid grid-cols-2 items-center">
            <img
              src="/images/3d_validation_cube.jpg"
              alt="3D Obsidian + Signal Red cube"
              className="w-full h-36 object-cover"
            />
            <div className="p-gutter-md flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-accent-red">WCAG 2.2 AA</span>
              <span className="font-title text-title-md text-cloud">Tokens · Unified</span>
              <span className="font-label text-label-sm text-muted">
                Bento grids · Steppers · Lucide icons
              </span>
            </div>
          </div>
        </section>

        {/* Tokens */}
        <section className="flex flex-col gap-gutter-lg">
          <h2 className="font-title text-title-lg text-cloud">1. Foundation tokens</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-gutter-sm">
            {SWATCHES.map((s) => (
              <div
                key={s.name}
                className="rounded-md bg-carbon border border-slate p-gutter-md flex flex-col gap-gutter-xs"
              >
                <div className={`h-10 rounded-sm ${s.token}`} />
                <span className="font-title text-title-md text-cloud">{s.name}</span>
                <span className="font-label text-label-sm text-muted">{s.desc}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Controls */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
          <Card className="flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-md text-cloud">
              2. Buttons, badges &amp; stepper (44px touch targets)
            </h2>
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
              <Badge tone="warning">Warning · Quota low</Badge>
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
                { id: '1', label: 'Batch Capital' },
                { id: '2', label: 'Order Tiers' },
                { id: '3', label: 'Dispatch Zones' },
                { id: '4', label: 'Escrow' },
              ]}
            />
          </Card>

          <Card className="flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-md text-cloud">3. Form controls &amp; OTP</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
              <Input id="ds-ok" label="Valid field" defaultValue="Kora Foods Lab" />
              <Input
                id="ds-err"
                label="Error state"
                defaultValue="invalid-gstin"
                error="Enter a valid 15-character GSTIN."
              />
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-cloud">6-digit OTP input</span>
              <OtpInput value={otp} onChange={setOtp} />
            </div>
            <CheckboxField id="ds-consent" defaultChecked label="Consent checkbox (44px touch area)" />
          </Card>
        </section>

        {/* Overlays & States */}
        <section className="flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <h2 className="font-title text-title-lg text-cloud">4. Overlays &amp; system states</h2>
            <div className="flex gap-gutter-sm">
              <Button size="sm" onClick={() => setModalOpen(true)}>
                Open accessible modal
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => notify('Design token update saved.')}
              >
                Trigger toast
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            <StatePanel
              kind="error"
              title="Dispatch zone estimate unavailable"
              description="The Batch Capital estimator timed out. Your pre-order rules are saved; please retry."
              requestId="req_8f92a1c4"
              actionLabel="Retry"
              onAction={() => notify('Retrying estimate request...')}
            />
            <StatePanel
              kind="permission"
              title="Owner or Admin role required"
              description="Your current role (Analyst) cannot approve batch escrow or export buyer dispatch manifests."
              actionLabel="Request access"
              onAction={() => notify('Access request sent to workspace Owner.')}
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
    </MarketingShell>
  );
}

'use client';

import type { FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { AccordionGroup, Button, Card, CheckboxField, Input, Select, Textarea } from '@hunchlabs/ui';
import { MarketingShell } from '@/components/marketing-shell';

const FAQ_GROUPS = [
  {
    heading: 'Setting up pre-order value',
    items: [
      {
        id: 'gs-1',
        title: 'How quickly can I set up my first pre-order batch?',
        content:
          'You can configure a product SKU, unit pre-order value, whole-order pack tiers, and your Assured Batch Capital target in about 10 minutes. Own-buyer batches go live after a quick verification.',
      },
      {
        id: 'gs-2',
        title: 'Do I need a monthly subscription to launch one product batch?',
        content:
          'No. You can create a free workspace, configure your pre-order value and whole-order dispatch rules, preview the buyer checkout, and pay a one-time setup fee per batch.',
      },
    ],
  },
  {
    heading: 'Assured Batch Capital & whole-order dispatch',
    items: [
      {
        id: 'rq-1',
        title: 'What is Assured Batch Capital for a seller’s first batch?',
        content:
          'Assured Batch Capital is the minimum verified pre-order value pool a seller needs in escrow before starting production of their first batch of product. It ensures raw materials, packaging, and dispatch costs are covered upfront.',
      },
      {
        id: 'rq-2',
        title: 'How does whole-order dispatch work?',
        content:
          'Instead of shipping unbacked individual orders piecemeal, commitments accumulate toward your batch MOQ. Once Assured Batch Capital hits 100%, you produce the batch and dispatch the whole order from a consolidated manifest.',
      },
    ],
  },
  {
    heading: 'Escrow, refunds & GST',
    items: [
      {
        id: 'pb-1',
        title: 'Are pre-orders, escrow holds, and GST invoices supported?',
        content:
          'Yes. HunchLabs is built specifically for setting up pre-order values for whole-order dispatch so sellers reach a backed batch capital threshold, with INR pricing and 18% GST tax invoices.',
      },
      {
        id: 'pb-2',
        title: 'What happens if a batch does not reach its Batch Capital goal?',
        content:
          'If verified pre-orders fall short of the Assured Batch Capital target by the cutoff date, the seller is protected from starting an under-funded batch and buyer commitments are refunded per the disclosed batch policy.',
      },
    ],
  },
];

export default function FaqPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [org, setOrg] = useState('');
  const [topic, setTopic] = useState('study');
  const [message, setMessage] = useState('');
  const [consent, setConsent] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (honeypot) return;
    if (!name.trim() || !email.includes('@') || !message.trim() || !consent) {
      setError('Please complete all required fields and accept the privacy consent checkbox.');
      return;
    }
    setError(null);
    setSubmitting(true);
    window.setTimeout(() => {
      setSubmitting(false);
      setSubmitted(true);
    }, 300);
  }

  return (
    <MarketingShell>
      {/* HERO */}
      <section className="hero-ambient pt-gutter-xl pb-section-sm px-gutter-md md:px-gutter-xl border-b border-slate">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
          <div className="lg:col-span-7 flex flex-col gap-gutter-md">
            <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
              Support &amp; answers
            </span>
            <h1 className="font-display text-display-lg-mobile md:text-display-lg text-cloud max-w-3xl text-balance">
              Answers &amp; batch desk support.
            </h1>
            <p className="font-body text-body-lg text-muted max-w-prose">
              Browse common questions on pre-order setup, Assured Batch Capital, and whole-order
              dispatch, or send an inquiry to our team.
            </p>
          </div>
          <div className="lg:col-span-5 rounded-md bg-gradient-to-b from-carbon to-obsidian border border-slate red-edge-top shadow-[0_20px_48px_-14px_rgba(0,0,0,0.9)] overflow-hidden grid grid-cols-1 sm:grid-cols-2 items-center">
            <img
              src="/images/3d_validation_cube.jpg"
              alt="3D obsidian batch protection cube"
              className="w-full h-44 sm:h-full object-cover"
            />
            <div className="p-gutter-lg flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-accent-red">100% Batch Capital</span>
              <span className="font-title text-title-md text-cloud">
                Batch &amp; dispatch support desk
              </span>
              <span className="font-body text-body-md text-muted">
                Direct guidance on pre-order values, whole-order MOQs, GST billing, and escrow
                rules.
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* FAQS + CONTACT */}
      <section className="py-section-lg px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
          <div className="lg:col-span-7 flex flex-col gap-gutter-xl">
            {FAQ_GROUPS.map((group) => (
              <div key={group.heading} className="flex flex-col gap-gutter-md">
                <h2 className="font-title text-title-lg text-cloud">{group.heading}</h2>
                <AccordionGroup items={group.items} />
              </div>
            ))}
          </div>

          <Card id="contact-form-section" redEdge className="lg:col-span-5 p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-lg">
            <div className="flex flex-col gap-gutter-xs">
              <h2 className="font-title text-title-lg text-cloud">Contact HunchLabs</h2>
              <p className="font-body text-body-md text-muted">
                Send a question about pre-order batches, Batch Capital thresholds, or GST billing.
              </p>
            </div>

            {submitted ? (
              <div className="rounded-sm bg-obsidian border border-success p-gutter-md flex flex-col gap-gutter-xs">
                <span className="font-title text-title-md text-cloud">Inquiry received</span>
                <p className="font-body text-body-md text-muted">
                  Thank you, {name}. Our batch operations desk will respond to {email} shortly.
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="self-start mt-gutter-xs"
                  onClick={() => {
                    setSubmitted(false);
                    setMessage('');
                  }}
                >
                  Send another message
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md" noValidate>
                <input
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                  className="hidden"
                  aria-hidden="true"
                />
                <Input
                  id="c-name"
                  label="Name"
                  required
                  placeholder="Your full name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <Input
                  id="c-email"
                  type="email"
                  label="Work email"
                  required
                  placeholder="name@company.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <Input
                  id="c-org"
                  label="Seller brand / organisation (optional)"
                  placeholder="Brand or manufacturer name"
                  value={org}
                  onChange={(e) => setOrg(e.target.value)}
                />
                <Select
                  id="c-type"
                  label="Inquiry type"
                  required
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                >
                  <option value="study">Pre-order value &amp; Batch Capital setup</option>
                  <option value="enterprise">Whole-order dispatch &amp; logistics</option>
                  <option value="billing">Escrow, payouts &amp; GST invoices</option>
                  <option value="privacy">Buyer protection &amp; refund terms</option>
                </Select>
                <Textarea
                  id="c-msg"
                  label="Message"
                  rows={3}
                  required
                  placeholder="Tell us about your first product batch, target pre-order value, or dispatch question..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                />
                <CheckboxField
                  id="c-consent"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  label={
                    <span>
                      I consent to HunchLabs processing this inquiry per the{' '}
                      <Link href="/legal#privacy" className="text-accent-red underline">
                        Privacy Policy
                      </Link>
                      .
                    </span>
                  }
                />
                {error ? (
                  <div
                    role="alert"
                    className="rounded-sm bg-primary-container border border-error p-gutter-sm font-label text-label-sm text-on-primary-container"
                  >
                    {error}
                  </div>
                ) : null}
                <Button type="submit" loading={submitting} className="w-full">
                  Send message
                </Button>
              </form>
            )}
          </Card>
        </div>
      </section>
    </MarketingShell>
  );
}

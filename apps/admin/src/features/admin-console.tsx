'use client';

import { useState } from 'react';
import { Menu, ShieldAlert, X } from 'lucide-react';
import type { PlatformRole } from '@hunchlabs/contracts';
import {
  Badge,
  BrandMark,
  Button,
  Card,
  CheckboxField,
  DemoDataBadge,
  StatePanel,
  Textarea,
  ThemeToggle,
  ToastBanner,
} from '@hunchlabs/ui';

type AdminSection = 'moderation' | 'quality' | 'finance' | 'flags' | 'audit';

interface ModerationCase {
  id: string;
  orgName: string;
  trigger: string;
  reviewer: string;
  evidence: string;
  status: 'IN_REVIEW' | 'CHANGES_REQUESTED' | 'APPROVED' | 'SUSPENDED';
}

interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  role: PlatformRole;
  action: string;
  reason: string;
}

const INITIAL_CASES: ModerationCase[] = [
  {
    id: 'BATCH-418',
    orgName: 'Kora Foods Lab',
    trigger: 'Whole-order carton MOQ',
    reviewer: 'S. Deshmukh',
    evidence:
      'Asset Pouch_Variant_A.jpg needs explicit 10×60g whole-order carton count and 14-day dispatch window.',
    status: 'IN_REVIEW',
  },
  {
    id: 'BATCH-417',
    orgName: 'Veda Skin Co.',
    trigger: 'First-batch capital floor',
    reviewer: 'Unassigned',
    evidence: 'Seller set ₹1,99,600 Assured Batch Capital without manufacturer lead-time confirmation.',
    status: 'IN_REVIEW',
  },
  {
    id: 'BATCH-416',
    orgName: 'PayFin Hardware',
    trigger: 'Escrow & GST terms',
    reviewer: 'A. Rao',
    evidence: 'POS Kit batch listing omitted 18% GST breakup on whole-order wholesale tiers.',
    status: 'IN_REVIEW',
  },
];

const INITIAL_AUDIT: AuditEntry[] = [
  {
    id: 'aud-1',
    timestamp: '14 Dec 2026 · 14:15 IST',
    actor: 'S. Deshmukh',
    role: 'MODERATOR',
    action: 'Assigned batch review BATCH-418',
    reason: 'Carton count and whole-order dispatch SLA verification required before opening pre-orders.',
  },
  {
    id: 'aud-2',
    timestamp: '14 Dec 2026 · 12:02 IST',
    actor: 'R. Iyer',
    role: 'FINANCE',
    action: 'Approved first-batch escrow release',
    reason: 'Reconciled 142 confirmed whole-order cartons against Assured Batch Capital ledger RC-IN-2026-Q4.',
  },
];

export function AdminConsole({ initialSection = 'moderation' }: { initialSection?: AdminSection }) {
  const [section, setSection] = useState<AdminSection>(initialSection);
  const [role, setRole] = useState<PlatformRole>('MODERATOR');
  const [mfaVerified, setMfaVerified] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [cases, setCases] = useState<ModerationCase[]>(INITIAL_CASES);
  const [selectedCaseId, setSelectedCaseId] = useState<string>('BATCH-418');
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [auditLog, setAuditLog] = useState<AuditEntry[]>(INITIAL_AUDIT);
  const [flags, setFlags] = useState({
    panelMarketplace: true,
    autoSpeederExclusion: true,
    reservationsModule: true,
  });
  const [toast, setToast] = useState<string | null>(null);

  const selectedCase = cases.find((c) => c.id === selectedCaseId) ?? cases[0];
  const canModerate = mfaVerified && (role === 'MODERATOR' || role === 'SUPER_ADMIN');
  const canFinance = mfaVerified && (role === 'FINANCE' || role === 'SUPER_ADMIN');
  const canFlags = mfaVerified && role === 'SUPER_ADMIN';

  function notify(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
  }

  function recordDecision(decision: 'CHANGES_REQUESTED' | 'APPROVED' | 'SUSPENDED', label: string) {
    if (!selectedCase) return;
    if (!canModerate) {
      setDecisionError('Requires verified MFA and MODERATOR or SUPER_ADMIN platform role.');
      return;
    }
    if (!reason.trim() || !confirmed) {
      setDecisionError('Enter a mandatory decision reason and tick the confirmation checkbox.');
      return;
    }
    setDecisionError(null);
    setCases((prev) =>
      prev.map((c) => (c.id === selectedCase.id ? { ...c, status: decision } : c)),
    );
    setAuditLog((prev) => [
      {
        id: `aud-${Date.now()}`,
        timestamp: 'Just now',
        actor: 'S. Deshmukh',
        role,
        action: `${label} on ${selectedCase.id} (${selectedCase.orgName})`,
        reason: reason.trim(),
      },
      ...prev,
    ]);
    setReason('');
    setConfirmed(false);
    notify(`Audit event logged: ${label} for ${selectedCase.id}.`);
  }

  const navItems: Array<{ id: AdminSection; label: string }> = [
    { id: 'moderation', label: `Batch underwriting (${cases.filter((c) => c.status === 'IN_REVIEW').length})` },
    { id: 'quality', label: 'Order fraud & risk (23)' },
    { id: 'finance', label: 'Escrow & dispatch reconciliation' },
    { id: 'flags', label: 'Policy & feature flags' },
    { id: 'audit', label: `Immutable audit trail (${auditLog.length})` },
  ];

  const sidebarContent = (
    <div className="h-full flex flex-col justify-between gap-gutter-lg">
      <div className="flex flex-col gap-gutter-lg">
        <div className="flex items-center justify-between px-2">
          <div>
            <BrandMark label="HunchLabs Ops" />
            <span className="font-label text-label-sm text-accent-red block mt-1">
              INTERNAL · PROD-IN
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close admin menu"
            className="lg:hidden w-8 h-8 rounded-full border border-slate bg-obsidian flex items-center justify-center text-cloud"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Admin modules" className="flex flex-col gap-1">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                setMobileMenuOpen(false);
              }}
              className={`text-left flex items-center rounded-sm px-3 py-2 font-label text-label-sm ${
                section === item.id
                  ? 'bg-obsidian border border-slate text-cloud'
                  : 'text-muted hover:text-cloud hover:bg-obsidian/50'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </div>

      <div className="border-t border-slate pt-gutter-md px-1 flex flex-col gap-gutter-sm">
        <div>
          <label htmlFor="admin-role-select" className="font-label text-label-sm text-muted block mb-1">
            Platform role
          </label>
          <select
            id="admin-role-select"
            value={role}
            onChange={(e) => setRole(e.target.value as PlatformRole)}
            className="w-full min-h-[36px] rounded-sm bg-obsidian border border-slate text-cloud px-2.5 py-1 font-label text-label-sm"
          >
            <option value="MODERATOR">MODERATOR</option>
            <option value="SUPPORT">SUPPORT</option>
            <option value="FINANCE">FINANCE</option>
            <option value="SUPER_ADMIN">SUPER_ADMIN</option>
          </select>
        </div>
        <button
          type="button"
          onClick={() => setMfaVerified((m) => !m)}
          className={`rounded-sm border px-3 py-1.5 font-label text-label-sm ${
            mfaVerified
              ? 'border-success bg-success/15 text-cloud'
              : 'border-error bg-primary-container text-on-primary-container'
          }`}
        >
          {mfaVerified ? 'MFA: Verified' : 'MFA: Unverified (Locked)'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-obsidian text-cloud">
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 min-h-screen flex-col bg-carbon border-r border-slate p-gutter-md sticky top-0 max-h-screen overflow-y-auto">
        {sidebarContent}
      </aside>

      {mobileMenuOpen ? (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-obsidian/80 backdrop-blur-sm flex"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <aside className="w-72 max-w-[85vw] h-full bg-carbon border-r border-slate p-gutter-md overflow-y-auto">
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-40 border-b border-slate bg-carbon px-gutter-md md:px-gutter-xl py-3 flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open admin menu"
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-sm border border-slate bg-obsidian text-cloud"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <Badge tone="primary">Internal Operations</Badge>
            <span className="font-title text-title-md text-cloud">
              Batch Underwriting &amp; Dispatch Ops
            </span>
          </div>
          <div className="flex items-center gap-gutter-sm">
            <DemoDataBadge label="Illustrative Ops Data" />
            <ThemeToggle compact />
          </div>
        </header>

        <main className="flex-1 max-w-[1280px] w-full mx-auto p-gutter-md md:p-gutter-xl flex flex-col gap-gutter-lg">
          {!mfaVerified ? (
            <StatePanel
              kind="permission"
              title="MFA verification required"
              description="Privileged platform actions are disabled until multi-factor authentication is verified."
              actionLabel="Verify MFA session"
              onAction={() => setMfaVerified(true)}
            />
          ) : null}

          {/* 6 KPI Cards */}
          <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-gutter-sm">
            <Card className="p-gutter-md">
              <span className="font-label text-label-sm text-muted block">Pending batches</span>
              <span className="font-headline text-headline-md text-cloud tabular-nums">
                {cases.filter((c) => c.status === 'IN_REVIEW').length}
              </span>
            </Card>
            <Card className="p-gutter-md">
              <span className="font-label text-label-sm text-muted block">Dispatch alerts</span>
              <span className="font-headline text-headline-md text-accent-red tabular-nums">6</span>
            </Card>
            <Card className="p-gutter-md">
              <span className="font-label text-label-sm text-muted block">Duplicate order flags</span>
              <span className="font-headline text-headline-md text-cloud tabular-nums">23</span>
            </Card>
            <Card className="p-gutter-md">
              <span className="font-label text-label-sm text-muted block">Escrow held</span>
              <span className="font-title text-title-md text-cloud tabular-nums">₹1,42,800</span>
            </Card>
            <Card className="p-gutter-md">
              <span className="font-label text-label-sm text-muted block">Settlement holds</span>
              <span className="font-headline text-headline-md text-cloud tabular-nums">2</span>
            </Card>
            <Card className="p-gutter-md">
              <span className="font-label text-label-sm text-muted block">Dispatch SLA open</span>
              <span className="font-headline text-headline-md text-cloud tabular-nums">9</span>
            </Card>
          </section>

          {section === 'moderation' ? (
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
              <Card className="lg:col-span-7 flex flex-col gap-gutter-md">
                <h1 className="font-title text-title-md text-cloud">
                  Pre-order batch underwriting queue
                </h1>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate font-label text-label-sm text-muted">
                        <th className="py-2 pr-3">Case</th>
                        <th className="py-2 pr-3">Organisation</th>
                        <th className="py-2 pr-3">Trigger</th>
                        <th className="py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate font-body text-body-md">
                      {cases.map((c) => {
                        const isSel = c.id === selectedCase?.id;
                        return (
                          <tr
                            key={c.id}
                            onClick={() => setSelectedCaseId(c.id)}
                            className={`cursor-pointer ${isSel ? 'bg-obsidian/80' : 'hover:bg-obsidian/40'}`}
                          >
                            <td className="py-2.5 pr-3 text-accent-red tabular-nums">{c.id}</td>
                            <td className="py-2.5 pr-3 text-cloud">{c.orgName}</td>
                            <td className="py-2.5 pr-3 text-muted">{c.trigger}</td>
                            <td className="py-2.5">
                              <Badge
                                tone={
                                  c.status === 'APPROVED'
                                    ? 'success'
                                    : c.status === 'SUSPENDED'
                                      ? 'error'
                                      : 'warning'
                                }
                              >
                                {c.status}
                              </Badge>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>

              {selectedCase ? (
                <Card variant="elevated" redEdge className="lg:col-span-5 p-0 overflow-hidden flex flex-col">
                  <img
                    src="/images/3d_millet_pouch.jpg"
                    alt="Submitted asset Pouch_Variant_A.jpg"
                    className="w-full h-36 object-cover"
                  />
                  <div className="p-gutter-lg flex flex-col gap-gutter-md">
                    <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                      <h2 className="font-title text-title-md text-cloud">
                        Case {selectedCase.id} · {selectedCase.orgName}
                      </h2>
                      <Badge tone="primary">{selectedCase.status}</Badge>
                    </div>
                    <p className="font-body text-body-md text-muted">{selectedCase.evidence}</p>
                    <Textarea
                      id="mod-reason"
                      label="Decision reason (required for audit log)"
                      required
                      rows={2}
                      placeholder="Specify carton MOQ update or approve Batch Capital threshold..."
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                    />
                    <CheckboxField
                      id="mod-confirm"
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                      label={`Confirm decision as ${role} (logged immutably)`}
                    />
                    {decisionError ? (
                      <div
                        role="alert"
                        className="rounded-sm bg-primary-container border border-error p-gutter-sm font-label text-label-sm text-on-primary-container"
                      >
                        {decisionError}
                      </div>
                    ) : null}
                    <div className="flex flex-wrap gap-gutter-sm">
                      <Button
                        size="sm"
                        disabled={!canModerate}
                        onClick={() => recordDecision('CHANGES_REQUESTED', 'Request changes')}
                      >
                        Request changes
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={!canModerate}
                        onClick={() => recordDecision('APPROVED', 'Approve')}
                      >
                        Approve
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={!canModerate}
                        onClick={() => recordDecision('SUSPENDED', 'Suspend')}
                      >
                        Suspend
                      </Button>
                    </div>
                  </div>
                </Card>
              ) : null}
            </section>
          ) : null}

          {section === 'quality' ? (
            <Card className="flex flex-col gap-gutter-md">
              <div className="flex items-center gap-gutter-sm">
                <ShieldAlert className="w-5 h-5 text-accent-red" aria-hidden="true" />
                <h1 className="font-title text-title-lg text-cloud">
                  Pre-order risk &amp; duplicate order triage
                </h1>
              </div>
              <p className="font-body text-body-md text-muted">
                Unverified payment attempts, duplicate buyer accounts, and non-serviceable pin codes
                are excluded prior to Assured Batch Capital calculation so sellers never start
                production on phantom orders.
              </p>
            </Card>
          ) : null}

          {section === 'finance' ? (
            canFinance ? (
              <Card className="flex flex-col gap-gutter-md">
                <h1 className="font-title text-title-lg text-cloud">
                  Dispatch logistics rate cards &amp; escrow reconciliation
                </h1>
                <div className="divide-y divide-slate font-body text-body-md">
                  <div className="py-2.5 flex justify-between">
                    <span className="text-muted">Rate Card RC-IN-2026-Q4 (Whole-Order Carton)</span>
                    <span className="text-cloud tabular-nums">₹80 hub dispatch + protection · 35% target margin</span>
                  </div>
                  <div className="py-2.5 flex justify-between">
                    <span className="text-muted">Escrow settlement holds</span>
                    <span className="text-accent-red tabular-nums">2 pending review</span>
                  </div>
                </div>
              </Card>
            ) : (
              <StatePanel
                kind="permission"
                title="Finance or Super Admin role required"
                description="Internal escrow ledgers and dispatch carrier rate cards are restricted to FINANCE and SUPER_ADMIN roles."
              />
            )
          ) : null}

          {section === 'flags' ? (
            <Card className="flex flex-col gap-gutter-md">
              <h1 className="font-title text-title-lg text-cloud">Policy &amp; feature flags</h1>
              {!canFlags ? (
                <p className="font-label text-label-sm text-accent-red">
                  Read-only: Switch to SUPER_ADMIN with MFA verified to toggle feature flags.
                </p>
              ) : null}
              <div className="flex flex-col gap-gutter-sm">
                <CheckboxField
                  id="flag-panel"
                  disabled={!canFlags}
                  checked={flags.panelMarketplace}
                  onChange={(e) =>
                    setFlags((f) => ({ ...f, panelMarketplace: e.target.checked }))
                  }
                  label="Enable HunchLabs Verified Buyer Network for pre-order batches"
                />
                <CheckboxField
                  id="flag-speeder"
                  disabled={!canFlags}
                  checked={flags.autoSpeederExclusion}
                  onChange={(e) =>
                    setFlags((f) => ({ ...f, autoSpeederExclusion: e.target.checked }))
                  }
                  label="Automatic duplicate order & unverified payment exclusion"
                />
                <CheckboxField
                  id="flag-res"
                  disabled={!canFlags}
                  checked={flags.reservationsModule}
                  onChange={(e) =>
                    setFlags((f) => ({ ...f, reservationsModule: e.target.checked }))
                  }
                  label="Whole-Order Pre-Orders & Assured Batch Capital Engine (Active)"
                />
              </div>
            </Card>
          ) : null}

          {section === 'audit' ? (
            <Card className="flex flex-col gap-gutter-md">
              <h1 className="font-title text-title-lg text-cloud">Immutable audit trail</h1>
              <div className="divide-y divide-slate">
                {auditLog.map((entry) => (
                  <div key={entry.id} className="py-3 flex flex-col gap-1">
                    <div className="flex flex-wrap justify-between gap-gutter-sm">
                      <span className="font-title text-title-md text-cloud">{entry.action}</span>
                      <span className="font-label text-label-sm text-muted tabular-nums">
                        {entry.timestamp} · {entry.actor} ({entry.role})
                      </span>
                    </div>
                    <span className="font-body text-body-md text-muted">{entry.reason}</span>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}
        </main>
      </div>
      <ToastBanner message={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

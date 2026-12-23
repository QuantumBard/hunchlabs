'use client';

import type { ReactNode } from 'react';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { hasOrganisationPermission, type Permission } from '@hunchlabs/auth';
import type { CreateCampaignInput, CreateProjectInput, OrganisationRole } from '@hunchlabs/contracts';
import { ToastBanner } from '@hunchlabs/ui';
import {
  hasCompletedOnboardingForContact,
  rememberOnboardedBuyerAccount,
  rememberOnboardedSellerAccount,
  rememberSellerAccount,
} from '@/lib/auth-flow';
import type {
  CampaignRecord,
  ExperimentQuestionBlock,
  ProjectWithSummary,
  WorkspaceSnapshot,
} from '@/lib/demo-types';
import {
  createDemoCampaignDraft,
  createDemoProject,
  createInitialDemoSnapshot,
  loadDemoSnapshot,
  resetDemoSnapshot,
  saveDemoSnapshot,
  setDemoActiveRole,
  transitionDemoCampaignStatus,
} from '@/lib/mock-service';

interface WorkspaceContextValue {
  snapshot: WorkspaceSnapshot;
  hydrated: boolean;
  isOffline: boolean;
  can: (permission: Permission) => boolean;
  notify: (message: string) => void;
  switchOrganisation: (orgId: string) => void;
  switchRole: (role: OrganisationRole) => void;
  switchAccountType: (accountType: 'BUYER' | 'SELLER') => void;
  signInDemo: (
    name: string,
    emailOrPhone: string,
    options?: {
      accountType?: 'BUYER' | 'SELLER';
      enableBoth?: boolean;
      onboardingCompleted?: boolean;
    },
  ) => void;
  signOutDemo: () => void;
  completeOnboarding: (payload: {
    name: string;
    orgName: string;
    orgType: 'D2C_BRAND' | 'STARTUP' | 'AGENCY' | 'ENTERPRISE' | 'INDIVIDUAL';
  }) => void;
  completeBuyerOnboarding: (payload: { name: string }) => void;
  deferOnboarding: () => void;
  createProject: (
    input: CreateProjectInput & { categoryLabel?: string; competitorContext?: string },
  ) => ProjectWithSummary;
  archiveProject: (projectId: string) => void;
  createCampaign: (
    projectId: string,
    input: CreateCampaignInput & { hypothesis?: string },
  ) => CampaignRecord;
  updateCampaign: (campaignId: string, updater: (prev: CampaignRecord) => CampaignRecord) => void;
  publishExperimentVersion: (campaignId: string, versionId: string) => void;
  cloneDraftVersion: (campaignId: string, questions?: ExperimentQuestionBlock[]) => void;
  transitionCampaign: (campaignId: string, nextStatus: CampaignRecord['status'], note: string) => void;
  topUpCredits: (credits: number, subtotalMinor: number) => void;
  inviteMember: (email: string, role: Exclude<OrganisationRole, 'OWNER'>) => void;
  submitRespondentStudy: (studyId: string) => string;
  withdrawConsent: (participationId: string) => void;
  resetDemo: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot>(() => createInitialDemoSnapshot());
  const [hydrated, setHydrated] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      setSnapshot(loadDemoSnapshot());
      setHydrated(true);
      setIsOffline(!navigator.onLine);
    });

    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const notify = useCallback((message: string) => {
    setToastMessage(message);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const updateAndPersist = useCallback((updater: (prev: WorkspaceSnapshot) => WorkspaceSnapshot) => {
    setSnapshot((prev) => {
      const next = updater(prev);
      saveDemoSnapshot(next);
      return next;
    });
  }, []);

  const can = useCallback(
    (permission: Permission) => hasOrganisationPermission(snapshot.session.activeRole, permission),
    [snapshot.session.activeRole],
  );

  const switchOrganisation = useCallback(
    (orgId: string) => {
      updateAndPersist((prev) => ({
        ...prev,
        session: { ...prev.session, activeOrganisationId: orgId },
      }));
      notify('Active workspace switched.');
    },
    [notify, updateAndPersist],
  );

  const switchRole = useCallback(
    (role: OrganisationRole) => {
      setSnapshot((prev) => setDemoActiveRole(prev, role));
      notify(`Role preview switched to ${role}.`);
    },
    [notify],
  );

  const switchAccountType = useCallback(
    (accountType: 'BUYER' | 'SELLER') => {
      updateAndPersist((prev) => ({
        ...prev,
        session: {
          ...prev.session,
          activeAccountType: accountType,
          hasBuyerAccount: accountType === 'BUYER' ? true : prev.session.hasBuyerAccount ?? true,
          hasSellerAccount: accountType === 'SELLER' ? true : prev.session.hasSellerAccount ?? false,
        },
      }));
      notify(
        accountType === 'BUYER'
          ? 'Switched to Buyer Pre-order Portal.'
          : 'Switched to Seller Workspace.',
      );
    },
    [notify, updateAndPersist],
  );

  const signInDemo = useCallback(
    (
      name: string,
      emailOrPhone: string,
      options?: {
        accountType?: 'BUYER' | 'SELLER';
        enableBoth?: boolean;
        onboardingCompleted?: boolean;
      },
    ) => {
      const accountType = options?.accountType ?? 'SELLER';
      const enableBoth = options?.enableBoth ?? accountType === 'SELLER';
      if (accountType === 'SELLER' || enableBoth) {
        rememberSellerAccount(emailOrPhone);
      }
      updateAndPersist((prev) => {
        const nextOnboardingCompleted =
          options?.onboardingCompleted !== undefined
            ? options.onboardingCompleted
            : hasCompletedOnboardingForContact(emailOrPhone, prev);

        return {
          ...prev,
          session: {
            ...prev.session,
            authenticated: true,
            name: name.trim() || prev.session.name,
            emailOrPhone: emailOrPhone.trim() || prev.session.emailOrPhone,
            activeAccountType: accountType,
            hasBuyerAccount: accountType === 'BUYER' || enableBoth,
            hasSellerAccount: accountType === 'SELLER' || enableBoth,
            onboardingCompleted: nextOnboardingCompleted,
          },
        };
      });
      notify(
        accountType === 'BUYER'
          ? 'Signed in to Buyer Pre-order Portal.'
          : 'Signed in to Seller Workspace.',
      );
    },
    [notify, updateAndPersist],
  );

  const signOutDemo = useCallback(() => {
    updateAndPersist((prev) => ({
      ...prev,
      session: { ...prev.session, authenticated: false },
    }));
    notify('Signed out.');
  }, [notify, updateAndPersist]);

  const completeOnboarding = useCallback(
    (payload: {
      name: string;
      orgName: string;
      orgType: 'D2C_BRAND' | 'STARTUP' | 'AGENCY' | 'ENTERPRISE' | 'INDIVIDUAL';
    }) => {
      updateAndPersist((prev) => {
        rememberSellerAccount(prev.session.emailOrPhone);
        rememberOnboardedSellerAccount(prev.session.emailOrPhone);
        const slug = payload.orgName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
        const updatedOrgs = prev.organisations.map((org) =>
          org.id === prev.session.activeOrganisationId
            ? {
                ...org,
                name: payload.orgName || org.name,
                slug: slug || org.slug,
                organisationType: payload.orgType,
              }
            : org,
        );
        return {
          ...prev,
          organisations: updatedOrgs,
          session: {
            ...prev.session,
            authenticated: true,
            name: payload.name || prev.session.name,
            activeAccountType: 'SELLER',
            hasSellerAccount: true,
            hasBuyerAccount: prev.session.hasBuyerAccount ?? true,
            onboardingCompleted: true,
          },
        };
      });
      notify('Workspace setup completed.');
    },
    [notify, updateAndPersist],
  );

  const completeBuyerOnboarding = useCallback(
    (payload: { name: string }) => {
      updateAndPersist((prev) => {
        rememberOnboardedBuyerAccount(prev.session.emailOrPhone);
        return {
          ...prev,
          session: {
            ...prev.session,
            authenticated: true,
            name: payload.name || prev.session.name,
            activeAccountType: 'BUYER',
            hasBuyerAccount: true,
            onboardingCompleted: true,
          },
        };
      });
      notify('Buyer profile setup completed.');
    },
    [notify, updateAndPersist],
  );

  const deferOnboarding = useCallback(() => {
    updateAndPersist((prev) => ({
      ...prev,
      session: {
        ...prev.session,
        activeAccountType: 'BUYER',
        hasBuyerAccount: true,
        onboardingCompleted: prev.session.onboardingCompleted,
      },
    }));
    notify('Onboarding skipped for now. You can complete it before buying or selling.');
  }, [notify, updateAndPersist]);

  const createProject = useCallback(
    (input: CreateProjectInput & { categoryLabel?: string; competitorContext?: string }) => {
      let created!: ProjectWithSummary;
      setSnapshot((prev) => {
        const res = createDemoProject(prev, input);
        created = res.project;
        return res.snapshot;
      });
      notify(`Product SKU "${input.name}" created.`);
      return created;
    },
    [notify],
  );

  const archiveProject = useCallback(
    (projectId: string) => {
      updateAndPersist((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId ? { ...p, status: 'ARCHIVED', updatedAt: new Date().toISOString() } : p,
        ),
      }));
      notify('Product SKU archived (read-only).');
    },
    [notify, updateAndPersist],
  );

  const createCampaign = useCallback(
    (projectId: string, input: CreateCampaignInput & { hypothesis?: string }) => {
      let created!: CampaignRecord;
      setSnapshot((prev) => {
        const res = createDemoCampaignDraft(prev, projectId, input);
        created = res.campaign;
        return res.snapshot;
      });
      notify(`Pre-order batch draft "${input.name}" saved.`);
      return created;
    },
    [notify],
  );

  const updateCampaign = useCallback(
    (campaignId: string, updater: (prev: CampaignRecord) => CampaignRecord) => {
      updateAndPersist((prev) => ({
        ...prev,
        campaigns: prev.campaigns.map((c) =>
          c.id === campaignId ? { ...updater(c), updatedAt: new Date().toISOString() } : c,
        ),
      }));
    },
    [updateAndPersist],
  );

  const publishExperimentVersion = useCallback(
    (campaignId: string, versionId: string) => {
      updateAndPersist((prev) => ({
        ...prev,
        campaigns: prev.campaigns.map((c) => {
          if (c.id !== campaignId) return c;
          return {
            ...c,
            versions: c.versions.map((v) =>
              v.id === versionId
                ? { ...v, status: 'PUBLISHED', publishedAt: new Date().toISOString() }
                : v,
            ),
          };
        }),
      }));
      notify('Pre-order configuration published as immutable.');
    },
    [notify, updateAndPersist],
  );

  const cloneDraftVersion = useCallback(
    (campaignId: string, questions?: ExperimentQuestionBlock[]) => {
      updateAndPersist((prev) => ({
        ...prev,
        campaigns: prev.campaigns.map((c) => {
          if (c.id !== campaignId) return c;
          const active = c.versions.find((v) => v.id === c.activeVersionId) ?? c.versions[0];
          const nextNum = c.versions.length + 1;
          const newId = crypto.randomUUID();
          const cloned = {
            id: newId,
            versionLabel: `v${nextNum}.0`,
            status: 'DRAFT' as const,
            questions: questions ?? active?.questions ?? [],
          };
          return {
            ...c,
            activeVersionId: newId,
            versions: [...c.versions, cloned],
          };
        }),
      }));
      notify('New editable draft version created.');
    },
    [notify, updateAndPersist],
  );

  const transitionCampaign = useCallback(
    (campaignId: string, nextStatus: CampaignRecord['status'], note: string) => {
      setSnapshot((prev) => transitionDemoCampaignStatus(prev, campaignId, nextStatus, note));
      notify(`Pre-order batch status updated to ${nextStatus}.`);
    },
    [notify],
  );

  const topUpCredits = useCallback(
    (credits: number, subtotalMinor: number) => {
      updateAndPersist((prev) => {
        const nextBalance = prev.availableCredits + credits;
        const gstMinor = Math.round(subtotalMinor * 0.18);
        const invoiceNumber = `INV-2026-${Math.floor(1000 + Math.random() * 8999)}`;
        return {
          ...prev,
          availableCredits: nextBalance,
          creditLedger: [
            {
              id: crypto.randomUUID(),
              dateLabel: 'Today',
              type: 'Purchase',
              amountCredits: credits,
              balanceAfter: nextBalance,
              reference: invoiceNumber,
              status: 'Settled',
            },
            ...prev.creditLedger,
          ],
          invoices: [
            {
              id: crypto.randomUUID(),
              invoiceNumber,
              dateLabel: 'Today',
              subtotalMinor,
              gstMinor,
              status: 'Paid',
            },
            ...prev.invoices,
          ],
        };
      });
      notify(`Added ${credits} batch credits (demo checkout settled).`);
    },
    [notify, updateAndPersist],
  );

  const inviteMember = useCallback(
    (email: string, role: Exclude<OrganisationRole, 'OWNER'>) => {
      updateAndPersist((prev) => ({
        ...prev,
        teamMembers: [
          ...prev.teamMembers,
          {
            id: crypto.randomUUID(),
            name: email.split('@')[0] ?? 'Invited teammate',
            email,
            role,
            status: 'INVITED',
            lastActiveLabel: 'Pending invite',
          },
        ],
      }));
      notify(`Invitation sent to ${email} as ${role}.`);
    },
    [notify, updateAndPersist],
  );

  const submitRespondentStudy = useCallback(
    (studyId: string) => {
      const receiptId = `RCPT-${Math.floor(10000 + Math.random() * 89999)}`;
      updateAndPersist((prev) => {
        const study = prev.respondentStudies.find((s) => s.id === studyId);
        if (!study) return prev;
        const now = new Date().toISOString();
        return {
          ...prev,
          respondentStudies: prev.respondentStudies.map((s) =>
            s.id === studyId ? { ...s, status: 'COMPLETED' } : s,
          ),
          respondentParticipations: [
            {
              id: crypto.randomUUID(),
              studyId,
              studyTitle: study.title,
              status: 'SUBMITTED',
              incentiveStatus: study.incentiveMinor > 0 ? 'PENDING' : 'APPROVED',
              incentiveMinor: study.incentiveMinor,
              submittedAt: now,
              receiptId,
              consentCapturedAt: now,
            },
            ...prev.respondentParticipations,
          ],
        };
      });
      notify(`Pre-order confirmed! Receipt ${receiptId}`);
      return receiptId;
    },
    [notify, updateAndPersist],
  );

  const withdrawConsent = useCallback(
    (participationId: string) => {
      updateAndPersist((prev) => ({
        ...prev,
        respondentParticipations: prev.respondentParticipations.map((p) =>
          p.id === participationId ? { ...p, consentWithdrawn: true } : p,
        ),
      }));
      notify('Pre-order cancellation & refund request recorded.');
    },
    [notify, updateAndPersist],
  );

  const resetDemo = useCallback(() => {
    setSnapshot(resetDemoSnapshot());
    notify('Demo workspace reset to initial sample state.');
  }, [notify]);

  return (
    <WorkspaceContext.Provider
      value={{
        snapshot,
        hydrated,
        isOffline,
        can,
        notify,
        switchOrganisation,
        switchRole,
        switchAccountType,
        signInDemo,
        signOutDemo,
        completeOnboarding,
        completeBuyerOnboarding,
        deferOnboarding,
        createProject,
        archiveProject,
        createCampaign,
        updateCampaign,
        publishExperimentVersion,
        cloneDraftVersion,
        transitionCampaign,
        topUpCredits,
        inviteMember,
        submitRespondentStudy,
        withdrawConsent,
        resetDemo,
      }}
    >
      {children}
      <ToastBanner message={toastMessage} onDismiss={() => setToastMessage(null)} />
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used within WorkspaceProvider');
  }
  return ctx;
}

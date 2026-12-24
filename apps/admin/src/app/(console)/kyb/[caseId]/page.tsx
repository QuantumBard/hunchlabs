import { PLATFORM_PERMISSIONS } from '@hunchlabs/auth';
import type { OrganisationAddressDto } from '@hunchlabs/contracts';
import { Badge, StatePanel, StatusBadge } from '@hunchlabs/ui';

import { CaseReview, SubjectDrift } from '@/components/case-review';
import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { KeyValueList, PageHeader, Section } from '@/components/page-header';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import { kybSubject, reviewResultFor } from '@/lib/decisions/case-subject';
import { formatDate, formatDateTime, label } from '@/lib/format';
import { sectionPermissions } from '@/lib/nav';

export const dynamic = 'force-dynamic';

function scoreTone(score: number | null) {
  if (score === null) return 'neutral' as const;
  if (score >= 85) return 'success' as const;
  return score >= 60 ? ('warning' as const) : ('error' as const);
}

function checklistTone(status: string) {
  if (status === 'PASSED') return 'success' as const;
  if (status === 'FAILED') return 'error' as const;
  return status === 'WARNING' || status === 'PENDING' ? ('warning' as const) : ('neutral' as const);
}

function address(value: OrganisationAddressDto | null): string {
  if (!value) return '—';
  return [value.line1, value.line2, value.city, value.district, `${value.stateCode} ${value.pincode}`].filter(Boolean).join(', ') + (value.verifiedFrom ? ` (verified from ${value.verifiedFrom})` : '');
}

export default async function KybCasePage({ params }: { params: Promise<{ caseId: string }> }) {
  const { caseId } = await params;
  const { staff, accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/kyb') });
  if (!allowed) return <NoAccess section="seller KYB" />;
  const client = createAdminClient(accessToken);
  const detail = await load('GET /v1/admin/moderation/cases/:caseId', () => client.moderation.caseDetail(caseId));
  if (!detail.ok) {
    return (
      <>
        <PageHeader title="KYB review" description={`Case ${caseId}`} />
        <EndpointState error={detail.error} subject="this case" />
      </>
    );
  }
  const { parts, drift } = kybSubject(detail.data.subject);
  const { profile, checklist, checks, documents, licences, payoutAccounts, agreements } = parts;
  const seeded = checklist?.map((item) => ({ code: item.code, autoResult: reviewResultFor(item.status) })) ?? null;

  return (
    <>
      <PageHeader
        title={`KYB: ${detail.data.organisation?.displayName ?? profile?.legalName ?? 'seller'}`}
        description="Name-match score ≥ 85 auto-passes, 60–84 needs your review, below 60 is a reject (Plan 02 §8.1)."
      />
      <CaseReview kase={detail.data} client={client} revalidate={`/kyb/${caseId}`} canDecide={staff.permissions.includes(PLATFORM_PERMISSIONS.MODERATION_DECIDE)} now={new Date()} seededChecklist={seeded}>
        <SubjectDrift parts={drift} />
        <Section title="Business profile" description="Masked as stored; full identifiers stay with the KYC provider.">
          {profile ? (
            <KeyValueList
              items={[
                ['Legal name', profile.legalName ?? '—'],
                ['Trade name', profile.tradeName ?? '—'],
                ['Entity type', label(profile.legalEntityType)],
                ['PAN', profile.panLast4 ? `••••••${profile.panLast4}${profile.panHolderType ? ` (holder type ${profile.panHolderType})` : ''}` : '—'],
                ['GST', `${label(profile.gstMode)}${profile.gstin ? ` · ${profile.gstin}` : ''}${profile.gstEnrolmentId ? ` · enrolment ${profile.gstEnrolmentId}` : ''}${profile.gstStateCode ? ` · ${profile.gstStateCode}` : ''}`],
                ['CIN / LLPIN', profile.cinOrLlpin ?? '—'],
                ['Udyam', profile.udyamNumber ?? '—'],
                ['Registered address', address(profile.registeredAddress)],
                ['Pickup address', address(profile.pickupAddress)],
                ['Return address', address(profile.returnAddress)],
                ['Authorised signatory', profile.authorisedSignatoryName ? `${profile.authorisedSignatoryName}, ${profile.authorisedSignatoryDesignation ?? ''}` : '—'],
                ['Support', [profile.supportEmail, profile.supportPhoneE164].filter(Boolean).join(' · ') || '—'],
                ['Grievance officer', profile.grievanceName ? `${profile.grievanceName} (${profile.grievanceDesignation ?? ''}) · ${[profile.grievanceEmail, profile.grievancePhoneE164].filter(Boolean).join(' · ')}` : '—'],
                ['Tier and caps', `${label(profile.tier)} · ${profile.maxLiveBatches} live batches`],
                ['Risk hold', profile.riskHold ? <Badge key="hold" tone="error">On hold</Badge> : 'No'],
              ]}
            />
          ) : (
            <p className="text-body-md text-muted">No profile in the snapshot.</p>
          )}
        </Section>
        <Section title="Verification checklist" description="What the seller sees. Your decision checklist starts from these results.">
          {checklist && checklist.length > 0 ? (
            <ul className="flex flex-col gap-gutter-xs">
              {checklist.map((item) => (
                <li key={item.code} className="flex flex-wrap items-center gap-gutter-sm text-body-md text-cloud">
                  <Badge tone={checklistTone(item.status)}>{label(item.status)}</Badge>
                  {label(item.code)}
                  {item.note ? <span className="text-muted">· {item.note}</span> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-body-md text-muted">No checklist in the snapshot.</p>
          )}
        </Section>
        <Section title="KYC checks" description="Redacted provider results.">
          {!checks || checks.length === 0 ? (
            <StatePanel kind="empty" title="No checks yet" description="The seller has not run any verification." />
          ) : (
            <ul className="flex flex-col gap-gutter-sm">
              {checks.map((check) => (
                <li key={check.id} className="rounded-md border border-slate p-gutter-md">
                  <div className="flex flex-wrap items-center gap-gutter-sm">
                    <span className="font-label text-label-lg text-cloud">{label(check.checkType)}</span>
                    <StatusBadge kind="kycCheck" status={check.status} />
                    <Badge tone={scoreTone(check.nameMatchScore)}>Name match {check.nameMatchScore ?? '—'}</Badge>
                  </div>
                  <p className="font-label text-label-sm text-muted">
                    {check.provider} · {formatDateTime(check.performedAt)}
                    {check.expiresAt ? ` · expires ${formatDate(check.expiresAt)}` : ''}
                  </p>
                  <p className="text-body-md text-muted">
                    {Object.entries(check.resultSummary)
                      .map(([key, value]) => `${label(key)}: ${value ?? '—'}`)
                      .join(' · ')}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Documents" description="Each open mints a 5-minute signed link and is recorded in the audit log.">
          {!documents || documents.length === 0 ? (
            <p className="text-body-md text-muted">No documents uploaded.</p>
          ) : (
            <ul className="flex flex-col gap-gutter-sm">
              {documents.map((document) => (
                <li key={document.id} className="flex flex-wrap items-center justify-between gap-gutter-sm rounded-md border border-slate p-gutter-sm">
                  <span className="text-body-md text-cloud">
                    {label(document.docType)}
                    <span className="block font-label text-label-sm text-muted">Uploaded {formatDateTime(document.createdAt)}</span>
                    {document.rejectionReason ? <span className="block font-label text-label-sm text-muted">Rejected: {document.rejectionReason}</span> : null}
                  </span>
                  <StatusBadge kind="document" status={document.status} />
                  <a href={`/files/${document.assetId}`} target="_blank" rel="noreferrer noopener" className="font-label text-label-lg text-cloud underline underline-offset-4">
                    Open document
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Licences">
          {!licences || licences.length === 0 ? (
            <p className="text-body-md text-muted">No licences on file.</p>
          ) : (
            <KeyValueList
              items={licences.map(
                (licence) =>
                  [
                    label(licence.licenceType),
                    <span key={licence.id}>
                      {licence.number} · {label(licence.verificationStatus)} · valid until {formatDate(licence.validUntil)}
                      {licence.documentAssetId ? (
                        <a href={`/files/${licence.documentAssetId}`} target="_blank" rel="noreferrer noopener" className="ml-gutter-sm underline underline-offset-4">
                          Open licence
                        </a>
                      ) : null}
                    </span>,
                  ] as const,
              )}
            />
          )}
        </Section>
        <Section title="Payout accounts" description="Releases wait 72 hours after an account change.">
          {!payoutAccounts || payoutAccounts.length === 0 ? (
            <p className="text-body-md text-muted">No payout account yet.</p>
          ) : (
            <KeyValueList
              items={payoutAccounts.map(
                (account) =>
                  [
                    `${account.accountHolderName}${account.isPrimary ? ' (primary)' : ''}`,
                    `••••${account.accountLast4} · ${account.ifsc} · ${label(account.status)}${account.coolingOffUntil ? ` · cooling off until ${formatDateTime(account.coolingOffUntil)}` : ''}`,
                  ] as const,
              )}
            />
          )}
        </Section>
        <Section title="Agreements">
          {!agreements || agreements.length === 0 ? (
            <p className="text-body-md text-muted">No agreement status in the snapshot.</p>
          ) : (
            <KeyValueList
              items={agreements.map(
                (agreement) =>
                  [
                    label(agreement.code),
                    agreement.acceptance && agreement.acceptance.documentVersion === agreement.currentVersion
                      ? `${agreement.currentVersion} accepted ${formatDateTime(agreement.acceptance.acceptedAt)}`
                      : `${agreement.currentVersion}: not accepted`,
                  ] as const,
              )}
            />
          )}
        </Section>
      </CaseReview>
    </>
  );
}

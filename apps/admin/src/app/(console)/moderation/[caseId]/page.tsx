import { PLATFORM_PERMISSIONS } from '@hunchlabs/auth';
import { Badge } from '@hunchlabs/ui';

import { CaseReview, SubjectDrift } from '@/components/case-review';
import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { KeyValueList, PageHeader, Section } from '@/components/page-header';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import { mediaSubject } from '@/lib/decisions/case-subject';
import { label } from '@/lib/format';
import { sectionPermissions } from '@/lib/nav';

export const dynamic = 'force-dynamic';

const text = (value: unknown) => (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : '—');

/** Media review and any subject without a dedicated screen. Media is approved or rejected only. */
export default async function ModerationCasePage({ params }: { params: Promise<{ caseId: string }> }) {
  const { caseId } = await params;
  const { staff, accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/moderation') });
  if (!allowed) return <NoAccess section="moderation" />;
  const client = createAdminClient(accessToken);
  const kase = await load('GET /v1/admin/moderation/cases/:caseId', () => client.moderation.caseDetail(caseId));
  if (!kase.ok) {
    return (
      <>
        <PageHeader title="Moderation case" description={`Case ${caseId}`} />
        <EndpointState error={kase.error} subject="this case" />
      </>
    );
  }
  const media = kase.data.subjectType === 'MEDIA' ? mediaSubject(kase.data.subject) : null;
  const productMedia = (kase.data.subject['productMedia'] ?? null) as Record<string, unknown> | null;
  const asset = media?.parts.asset ?? null;
  return (
    <>
      <PageHeader title={`${label(kase.data.subjectType)} review`} description={`Case ${caseId}`} />
      <CaseReview kase={kase.data} client={client} revalidate={`/moderation/${caseId}`} canDecide={staff.permissions.includes(PLATFORM_PERMISSIONS.MODERATION_DECIDE)} now={new Date()}>
        <SubjectDrift parts={media?.drift ?? []} />
        {kase.data.subjectType === 'MEDIA' ? (
          <Section title="Media" description="Renders must be labelled as renders. Ask for a new upload in the notes when rejecting.">
            {asset?.publicUrl ? <img src={asset.publicUrl} alt={text(productMedia?.['altText'])} className="max-h-[480px] rounded-md border border-slate object-contain" /> : <p className="text-body-md text-muted">No preview available.</p>}
            <KeyValueList
              items={[
                ['Role', label(text(productMedia?.['role']))],
                ['Alt text', text(productMedia?.['altText'])],
                ['Render', productMedia?.['isRender'] === true ? <Badge key="render" tone="warning">Render</Badge> : 'No'],
                ['Moderation', label(text(productMedia?.['moderationStatus']))],
                ['File', asset ? `${asset.mimeType} · ${Math.round(asset.sizeBytes / 1024)} KB · scan ${label(asset.scanStatus)}` : '—'],
              ]}
            />
          </Section>
        ) : null}
      </CaseReview>
    </>
  );
}

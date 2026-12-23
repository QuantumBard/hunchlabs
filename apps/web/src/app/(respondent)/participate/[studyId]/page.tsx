'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { CheckCircle2 } from 'lucide-react';
import { Badge, Button, Card, StatePanel, Textarea } from '@hunchlabs/ui';
import { RespondentShell } from '@/components/respondent-shell';
import { useWorkspace } from '@/hooks/use-workspace';

export default function ParticipateStudyPage() {
  const params = useParams<{ studyId: string }>();
  const router = useRouter();
  const { snapshot, hydrated, submitRespondentStudy } = useWorkspace();
  const study = snapshot.respondentStudies.find((s) => s.id === params.studyId);

  useEffect(() => {
    if (hydrated && snapshot.session.authenticated && !snapshot.session.onboardingCompleted) {
      router.replace(`/onboarding?intent=buyer&redirect=/participate/${params.studyId}`);
    }
  }, [
    hydrated,
    params.studyId,
    router,
    snapshot.session.authenticated,
    snapshot.session.onboardingCompleted,
  ]);

  const [stepIdx, setStepIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [disqualified, setDisqualified] = useState(false);
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState('Pre-order draft saved locally');

  useEffect(() => {
    if (!study) return;
    queueMicrotask(() => {
      try {
        const saved = window.localStorage.getItem(`hl_resp_draft_${study.id}`);
        if (saved) setAnswers(JSON.parse(saved) as Record<string, string>);
      } catch {
        // Ignore storage failures.
      }
    });
  }, [study]);

  if (hydrated && snapshot.session.authenticated && !snapshot.session.onboardingCompleted) {
    return (
      <RespondentShell>
        <div className="py-gutter-xl text-center font-body text-body-md text-muted">
          Redirecting to onboarding...
        </div>
      </RespondentShell>
    );
  }

  if (!study) {
    return (
      <RespondentShell>
        <StatePanel
          kind="empty"
          title="Pre-order session unavailable"
          description="Return to open pre-order batches to start a valid reservation."
          actionLabel="View pre-orders"
          actionHref="/studies"
        />
      </RespondentShell>
    );
  }

  const questions = study.questions;
  const current = questions[stepIdx];

  function setAnswer(key: string, value: string) {
    setAnswers((prev) => {
      const next = { ...prev, [key]: value };
      try {
        window.localStorage.setItem(`hl_resp_draft_${study?.id}`, JSON.stringify(next));
      } catch {
        // Ignore storage failures.
      }
      return next;
    });
    setSaveStatus('Pre-order draft saved locally');
  }

  function handleNext() {
    if (!current) return;
    const answerVal = answers[current.key] ?? '';
    if (current.required && !answerVal.trim()) return;

    if (current.isScreener && answerVal === 'none') {
      setDisqualified(true);
      return;
    }

    if (stepIdx < questions.length - 1) {
      setStepIdx((i) => i + 1);
      return;
    }

    const id = submitRespondentStudy(study!.id);
    try {
      window.localStorage.removeItem(`hl_resp_draft_${study!.id}`);
    } catch {
      // Ignore.
    }
    setReceiptId(id);
  }

  if (disqualified) {
    return (
      <RespondentShell>
        <Card variant="elevated" className="flex flex-col gap-gutter-md">
          <Badge tone="neutral" className="self-start">
            Hub check complete
          </Badge>
          <h1 className="font-headline text-headline-md text-cloud">
            Outside first-batch dispatch hubs
          </h1>
          <p className="font-body text-body-md text-muted">
            Batch #01 whole-order dispatch currently covers Bengaluru, Mumbai, and Pune hubs. No
            escrow hold was created, and you can explore other open batches anytime.
          </p>
          <Link
            href="/studies"
            className="self-start rounded-full bg-dark-primary text-dark-on-primary px-5 py-2.5 font-label text-label-lg"
          >
            Back to pre-orders
          </Link>
        </Card>
      </RespondentShell>
    );
  }

  if (receiptId) {
    return (
      <RespondentShell>
        <Card variant="elevated" redEdge className="flex flex-col gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            <CheckCircle2 className="w-6 h-6 text-accent-red" aria-hidden="true" />
            <h1 className="font-headline text-headline-md text-cloud">Pre-order confirmed</h1>
          </div>
          <p className="font-body text-body-md text-muted">
            Your whole-order reservation is locked in escrow and added toward the seller&apos;s
            Assured Batch Capital for Batch #01 production.
          </p>
          <div className="rounded-sm bg-obsidian border border-slate p-gutter-md flex justify-between items-center">
            <span className="font-label text-label-sm text-muted">Pre-order receipt</span>
            <span className="font-title text-title-md text-cloud tabular-nums">{receiptId}</span>
          </div>
          <div className="flex flex-wrap gap-gutter-sm">
            <Link
              href="/rewards"
              className="rounded-full bg-dark-primary text-dark-on-primary px-5 py-2.5 font-label text-label-lg"
            >
              Track dispatch status
            </Link>
            <Link
              href="/studies"
              className="rounded-full border border-slate bg-obsidian px-5 py-2.5 font-label text-label-lg text-cloud"
            >
              Browse pre-orders
            </Link>
          </div>
        </Card>
      </RespondentShell>
    );
  }

  const currentVal = current ? answers[current.key] ?? '' : '';
  const pct = Math.round(((stepIdx + 1) / questions.length) * 100);

  return (
    <RespondentShell>
      <div className="flex flex-col gap-gutter-xs">
        <div className="flex items-center justify-between font-label text-label-sm">
          <span className="text-accent-red tabular-nums">
            Step {stepIdx + 1} of {questions.length}
          </span>
          <span className="text-muted">{saveStatus}</span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-carbon overflow-hidden">
          <div className="h-full bg-dark-primary transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {current ? (
        <Card variant="elevated" redEdge className="flex flex-col gap-gutter-md">
          <h1 className="font-title text-title-lg text-cloud">{current.title}</h1>

          {current.options ? (
            <div className="flex flex-col gap-gutter-sm">
              {current.options.map((opt) => {
                const selected = currentVal === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setAnswer(current.key, opt.key)}
                    className={`w-full min-h-[48px] text-left rounded-sm border p-gutter-md flex flex-col gap-gutter-sm transition-colors ${
                      selected
                        ? 'bg-primary-container/40 border-accent-red text-cloud'
                        : 'bg-obsidian border-slate text-cloud hover:border-muted'
                    }`}
                  >
                    {opt.imageUrl ? (
                      <img
                        src={opt.imageUrl}
                        alt={opt.label}
                        className="w-full h-36 object-cover rounded-sm border border-slate"
                      />
                    ) : null}
                    <span className="font-body text-body-md">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <Textarea
              id={`resp-${current.key}`}
              label="Delivery or packaging note"
              rows={3}
              placeholder="Optional whole-order delivery instructions..."
              value={currentVal}
              onChange={(e) => setAnswer(current.key, e.target.value)}
            />
          )}

          <div className="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-slate">
            <Button
              variant="secondary"
              disabled={stepIdx === 0}
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
            >
              Back
            </Button>
            <Button
              disabled={current.required && !currentVal.trim()}
              onClick={handleNext}
            >
              {stepIdx === questions.length - 1 ? 'Confirm pre-order' : 'Next'}
            </Button>
          </div>
        </Card>
      ) : null}
    </RespondentShell>
  );
}

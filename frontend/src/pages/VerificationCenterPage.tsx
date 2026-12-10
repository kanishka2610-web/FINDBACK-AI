import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, FileUp, Flag, Lock, MapPin, ShieldCheck } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { StatusBadge } from '@/components/common/StatusBadge';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { EmptyState } from '@/components/common/EmptyState';
import { SAFE_MEETUP_ZONES } from '@/config/constants';
import { useToast } from '@/context/ToastContext';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { verificationService } from '@/services/verificationService';
import type { VerificationCase } from '@/types/verification';

const REVIEW_STEPS = [
  'Challenge Ready',
  'Answers Submitted',
  'AI / Finder Review',
  'Safe Handover',
  'Recovered',
];

function getStepIndex(status: VerificationCase['status']): number {
  switch (status) {
    case 'challenge_ready':
      return 0;
    case 'submitted':
      return 1;
    case 'finder_review':
      return 2;
    case 'auto_verified':
    case 'approved':
    case 'handover_scheduled':
      return 3;
    case 'recovered':
      return 4;
    default:
      return 1;
  }
}

export function VerificationCenterPage() {
  useDocumentTitle('Verification Center');
  const { showToast } = useToast();

  const [cases, setCases] = useState<VerificationCase[]>([]);
  const [activeId, setActiveId] = useState<string>('');
  const [answerMap, setAnswerMap] = useState<Record<string, string>>({});
  const [evidenceNames, setEvidenceNames] = useState<string[]>([]);
  const [selectedZone, setSelectedZone] = useState(SAFE_MEETUP_ZONES[0].name);
  const [scheduledAt, setScheduledAt] = useState(
    new Date(Date.now() + 86400000).toISOString().slice(0, 16)
  );
  const [contactConsent, setContactConsent] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    void verificationService
      .listCases()
      .then((res) => {
        if (!active) return;
        setCases(res);
        if (res[0]) {
          setActiveId(res[0].id);
          const initialAnswers: Record<string, string> = {};
          for (const a of res[0].answers) {
            initialAnswers[a.questionId] = a.response;
          }
          setAnswerMap(initialAnswers);
          if (res[0].handover) {
            setSelectedZone(res[0].handover.safeZoneName || SAFE_MEETUP_ZONES[0].name);
            if (res[0].handover.scheduledAt) {
              setScheduledAt(res[0].handover.scheduledAt.slice(0, 16));
            }
            setContactConsent(Boolean(res[0].handover.claimantConsent));
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Unable to load verification cases.';
        setLoadError(msg);
        showToast('Failed to load verification cases', msg, 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [showToast]);

  const activeCase = cases.find((c) => c.id === activeId) ?? cases[0];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeCase) return;
    setSubmitting(true);
    try {
      const answers = activeCase.questions.map((q) => ({
        questionId: q.id,
        response: answerMap[q.id] ?? '',
      }));
      const updated = await verificationService.submitAnswers(
        activeCase.id,
        answers,
        evidenceNames
      );
      setCases((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      showToast(
        updated.status === 'auto_verified' ? 'Ownership Verified!' : 'Submitted for Review',
        updated.aiSummary ?? 'Your responses have been evaluated.',
        'success'
      );
    } catch (err) {
      showToast(
        'Submission failed',
        err instanceof Error ? err.message : 'Unable to submit verification answers.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleReviewDecision = async (decision: 'approve' | 'reject') => {
    if (!activeCase) return;
    setSubmitting(true);
    try {
      const updated = await verificationService.reviewVerification(activeCase.id, decision);
      setCases((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      showToast(
        decision === 'approve' ? 'Ownership Approved' : 'Verification Rejected',
        decision === 'approve'
          ? 'Recovery case opened cleanly.'
          : 'Claimant notified of rejection.',
        decision === 'approve' ? 'success' : 'info'
      );
    } catch (err) {
      showToast(
        'Review action failed',
        err instanceof Error ? err.message : 'Unable to save review decision.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmRecovery = async () => {
    if (!activeCase) return;
    setSubmitting(true);
    try {
      const updated = await verificationService.confirmRecovery(activeCase.id);
      setCases((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      showToast('Recovery Confirmed!', 'Item marked as safely returned.', 'success');
    } catch (err) {
      showToast(
        'Confirmation failed',
        err instanceof Error ? err.message : 'Unable to confirm recovery.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleScheduleHandover = async () => {
    if (!activeCase || !scheduledAt) return;
    setSubmitting(true);
    try {
      const updated = await verificationService.scheduleHandover(
        activeCase.id,
        selectedZone,
        new Date(scheduledAt).toISOString()
      );
      setCases((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      showToast('Handover scheduled', `${selectedZone} proposed safely.`, 'success');
    } catch (err) {
      showToast(
        'Scheduling failed',
        err instanceof Error ? err.message : 'Unable to schedule handover.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleContactConsent = async (consent: boolean) => {
    if (!activeCase) return;
    setContactConsent(consent);
    try {
      const updated = await verificationService.setContactConsent(activeCase.id, consent);
      setCases((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      showToast(
        consent ? 'Contact consent enabled' : 'Contact consent withdrawn',
        updated.handover?.contactUnlocked
          ? 'Both parties consented—recovery coordination is unlocked.'
          : 'Waiting for the other party to also consent before contact details unlock.',
        'info'
      );
    } catch (err) {
      setContactConsent(!consent);
      showToast(
        'Consent update failed',
        err instanceof Error ? err.message : 'Unable to update consent.',
        'error'
      );
    }
  };

  const handleReportDispute = async () => {
    if (!activeCase || disputeReason.trim().length < 5) return;
    setSubmitting(true);
    try {
      const updated = await verificationService.reportDispute(
        activeCase.id,
        disputeReason.trim()
      );
      setCases((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      showToast(
        'Dispute logged',
        'Escalated to Trust & Safety administrators for human review.',
        'info'
      );
      setDisputeReason('');
    } catch (err) {
      showToast(
        'Failed to log dispute',
        err instanceof Error ? err.message : 'Unable to submit dispute.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
            Ownership Verification Center
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Answer private challenge questions and upload supporting proof to unlock safe handover coordination.
          </p>
        </div>

        {loadError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
          >
            {loadError}
          </div>
        )}

        {loading ? (
          <LoadingSkeleton variant="list" count={3} />
        ) : !activeCase ? (
          <EmptyState
            title="No verification cases active"
            description="Select a potential match in your dashboard to initiate ownership verification."
          />
        ) : (
          <div className="space-y-6">
            {/* Case Summary & Stepper */}
            <section className="surface-card rounded-2xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="font-mono-tabular text-xs text-slate-500">
                    Case #{activeCase.id} &bull; Attempt {activeCase.attemptCount}/{activeCase.maxAttempts}
                  </span>
                  <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                    {activeCase.itemTitle}
                  </h2>
                </div>
                <StatusBadge status={activeCase.status} />
              </div>

              <ol className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
                {REVIEW_STEPS.map((label, idx) => {
                  const currentIdx = getStepIndex(activeCase.status);
                  const completed = idx <= currentIdx;
                  return (
                    <li
                      key={label}
                      className={`rounded-xl border p-3 text-xs font-semibold ${
                        completed
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
                      }`}
                    >
                      <span className="font-mono-tabular block text-[10px] opacity-75">
                        Step {idx + 1}
                      </span>
                      {label}
                    </li>
                  );
                })}
              </ol>

              {activeCase.aiSummary && (
                <div className="mt-5 space-y-3 rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
                  <p className="font-semibold">
                    Advisory Verification Summary (Score:{' '}
                    <span className="font-mono-tabular">
                      {Math.round((activeCase.ownershipConfidence ?? 0) * 100)}%
                    </span>
                    )
                  </p>
                  <p className="text-xs">{activeCase.aiSummary}</p>
                  {activeCase.status === 'finder_review' && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleReviewDecision('approve')}
                        className="min-h-11 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        Approve Ownership
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleReviewDecision('reject')}
                        className="min-h-11 rounded-xl border border-red-200 bg-white px-4 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-900 dark:bg-slate-900 dark:text-red-300"
                      >
                        Reject Claim
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Handover Section when verified */}
            {activeCase.handover && activeCase.status !== 'recovered' && (
              <section className="surface-card space-y-4 rounded-2xl border-emerald-300 p-6 dark:border-emerald-800">
                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                  <h3 className="text-base font-bold">Safe Handover &amp; Recovery Plan</h3>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="handover-zone-select"
                      className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      Public Safe Meetup Location
                    </label>
                    <select
                      id="handover-zone-select"
                      value={selectedZone}
                      onChange={(e) => setSelectedZone(e.target.value)}
                      className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      {SAFE_MEETUP_ZONES.map((z) => (
                        <option key={z.id} value={z.name}>
                          {z.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="handover-datetime"
                      className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      Proposed Handover Date &amp; Time
                    </label>
                    <input
                      id="handover-datetime"
                      type="datetime-local"
                      value={scheduledAt}
                      onChange={(e) => setScheduledAt(e.target.value)}
                      className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-900 sm:text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={submitting || !scheduledAt}
                    onClick={() => void handleScheduleHandover()}
                    className="min-h-11 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    Save Handover Schedule
                  </button>
                  {activeCase.handover.contactUnlocked && (
                    <span className="rounded-lg bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      Mutual contact unlocked
                    </span>
                  )}
                </div>

                <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:bg-slate-800/70 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={contactConsent}
                    onChange={(e) => void handleToggleContactConsent(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>
                    I consent to share recovery coordination details once the other party also consents.
                  </span>
                </label>

                <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/70">
                  <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <MapPin className="h-4 w-4 text-blue-600" aria-hidden="true" />
                    Selected Public Zone: <strong className="text-slate-900 dark:text-white">{selectedZone}</strong>
                  </p>
                  <p className="font-mono-tabular mt-1 text-lg font-bold tracking-widest text-slate-900 dark:text-white">
                    Handover PIN: {activeCase.handover.confirmationPinPreview ?? '••••••'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleConfirmRecovery()}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Confirm Safe Recovery Complete
                  </button>

                  <div className="flex flex-1 items-center gap-2 sm:max-w-sm">
                    <input
                      type="text"
                      aria-label="Dispute reason"
                      value={disputeReason}
                      onChange={(e) => setDisputeReason(e.target.value)}
                      placeholder="Report a handover dispute..."
                      className="min-h-11 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-900 sm:text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      disabled={submitting || disputeReason.trim().length < 5}
                      onClick={() => void handleReportDispute()}
                      className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-700 disabled:opacity-40 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
                    >
                      <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                      Dispute
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* Verification Questions Form */}
            {activeCase.status !== 'recovered' && (
              <form onSubmit={(e) => void handleSubmit(e)} className="surface-card space-y-5 rounded-2xl p-6">
                <div className="flex items-center gap-2">
                  <Lock className="h-4 w-4 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    Private Ownership Questions
                  </h3>
                </div>

                {activeCase.questions.map((q, idx) => (
                  <div key={q.id} className="space-y-1.5">
                    <label
                      htmlFor={`question-${q.id}`}
                      className="block text-sm font-medium text-slate-900 dark:text-slate-100"
                    >
                      {idx + 1}. {q.questionText}
                    </label>
                    {q.hint && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">{q.hint}</p>
                    )}
                    <textarea
                      id={`question-${q.id}`}
                      required
                      rows={2}
                      value={answerMap[q.id] ?? ''}
                      onChange={(e) => setAnswerMap({ ...answerMap, [q.id]: e.target.value })}
                      placeholder="Provide your private answer..."
                      className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                ))}

                <div>
                  <label
                    htmlFor="evidence-upload"
                    className="mb-1.5 block text-sm font-medium text-slate-900 dark:text-slate-100"
                  >
                    Supporting Proof (Receipt, Serial Screenshot, or Prior Photo)
                  </label>
                  <label
                    htmlFor="evidence-upload"
                    className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-700 hover:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  >
                    <FileUp className="h-4 w-4 text-blue-600" aria-hidden="true" />
                    <span>
                      {evidenceNames.length > 0
                        ? `Attached: ${evidenceNames.join(', ')}`
                        : 'Attach receipt or prior ownership photo (optional)'}
                    </span>
                    <input
                      id="evidence-upload"
                      type="file"
                      multiple
                      accept="image/*,.pdf"
                      className="sr-only"
                      onChange={(e) => {
                        const files = Array.from(e.target.files ?? []).map((f) => f.name);
                        setEvidenceNames(files);
                      }}
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-11 rounded-xl bg-blue-600 px-6 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {submitting ? 'Evaluating Answers...' : 'Submit Verification Responses'}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}

import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, MapPin, ShieldCheck, Sparkles, XCircle } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { StatusBadge } from '@/components/common/StatusBadge';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { LocationPicker } from '@/components/items/LocationPicker';
import { useToast } from '@/context/ToastContext';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { matchesService } from '@/services/matchesService';
import { verificationService } from '@/services/verificationService';
import type { MatchCandidate } from '@/types/match';

export function MatchDetailsPage() {
  useDocumentTitle('Match Details');
  const { matchId = 'mat-901' } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [match, setMatch] = useState<MatchCandidate | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [startingVerify, setStartingVerify] = useState(false);
  const [dismissOpen, setDismissOpen] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    void matchesService
      .getMatchById(matchId)
      .then((res) => {
        if (active) setMatch(res);
      })
      .catch((err) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Unable to load match details.';
        setLoadError(msg);
        showToast('Unable to load match', msg, 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [matchId, showToast]);

  const handleStartVerification = async () => {
    if (!match) return;
    setStartingVerify(true);
    try {
      await verificationService.startVerification(match.id);
      showToast(
        'Ownership challenge ready',
        'Answer the private questions in the Verification Center.',
        'success'
      );
      navigate('/verification');
    } catch (err) {
      showToast(
        'Unable to start verification',
        err instanceof Error ? err.message : 'Please try again.',
        'error'
      );
    } finally {
      setStartingVerify(false);
    }
  };

  const handleDismiss = async () => {
    if (!match) return;
    try {
      await matchesService.dismissMatch(match.id);
      setDismissOpen(false);
      showToast('Match dismissed', 'Removed from your active candidate queue.', 'info');
      navigate('/dashboard');
    } catch (err) {
      showToast(
        'Failed to dismiss match',
        err instanceof Error ? err.message : 'Please try again.',
        'error'
      );
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        {loading ? (
          <LoadingSkeleton variant="card" count={2} />
        ) : loadError ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
          >
            {loadError}
          </div>
        ) : !match ? (
          <EmptyState
            title="Match candidate not found"
            description="This match may have been dismissed or resolved."
          />
        ) : (
          <>
            {/* Match Summary Header */}
            <div className="surface-card flex flex-col justify-between gap-4 rounded-2xl p-6 sm:flex-row sm:items-center">
              <div className="flex items-center gap-4">
                <div className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-2xl bg-violet-600 text-white shadow-sm">
                  <span className="font-mono-tabular text-2xl font-bold">
                    {Math.round(match.overallScore * 100)}%
                  </span>
                  <span className="text-[10px] font-semibold tracking-wider uppercase">
                    Confidence
                  </span>
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={match.confidenceTier} />
                    <StatusBadge status={match.status} />
                  </div>
                  <h1 className="mt-2 text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
                    {match.lostItem.title}
                  </h1>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {match.distanceKm.toFixed(2)} km apart &bull; Reported {match.timeDeltaHours.toFixed(1)} hours after loss
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => setDismissOpen(true)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                  Not My Item
                </button>
                <button
                  type="button"
                  disabled={startingVerify}
                  onClick={() => void handleStartVerification()}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  {startingVerify ? 'Preparing Questions...' : 'Start Ownership Verification'}
                </button>
              </div>
            </div>

            {/* AI Explanation */}
            <section className="surface-card rounded-2xl p-6">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
                <Sparkles className="h-4 w-4 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                Why FindBack AI Flagged This Match
              </h2>
              <ul className="mt-4 space-y-2.5">
                {match.aiRationale.map((reason, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <span>{reason}</span>
                  </li>
                ))}
              </ul>
            </section>

            {/* Side-by-side comparison */}
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {[
                { label: 'Your Lost Report', item: match.lostItem },
                { label: 'Matched Found Report', item: match.foundItem },
              ].map(({ label, item }) => (
                <article key={item.id} className="surface-card overflow-hidden rounded-2xl">
                  {item.imageUrls[0] && (
                    <img
                      src={item.imageUrls[0]}
                      alt={item.title}
                      className="h-52 w-full object-cover"
                    />
                  )}
                  <div className="space-y-3 p-5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                        {label}
                      </span>
                      <StatusBadge status={item.type} />
                    </div>
                    <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                      {item.title}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      {item.publicDescription}
                    </p>
                    <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                      <MapPin className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                      {item.location.addressLabel}
                    </p>
                  </div>
                </article>
              ))}
            </div>

            {/* Map Overlay */}
            <section className="surface-card space-y-3 rounded-2xl p-6">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Spatial Comparison
              </h2>
              <LocationPicker
                readonly
                heightClassName="h-64"
                markers={[
                  {
                    id: match.lostItem.id,
                    title: `Lost: ${match.lostItem.title}`,
                    lat: match.lostItem.location.lat,
                    lng: match.lostItem.location.lng,
                    type: 'lost',
                    addressLabel: match.lostItem.location.addressLabel,
                  },
                  {
                    id: match.foundItem.id,
                    title: `Found: ${match.foundItem.title}`,
                    lat: match.foundItem.location.lat,
                    lng: match.foundItem.location.lng,
                    type: 'found',
                    addressLabel: match.foundItem.location.addressLabel,
                  },
                ]}
              />
            </section>
          </>
        )}

        <ConfirmationModal
          open={dismissOpen}
          title="Dismiss this candidate match?"
          description="This match will be hidden from your active dashboard. You can still browse public items later if needed."
          confirmLabel="Dismiss Match"
          tone="danger"
          onConfirm={() => void handleDismiss()}
          onCancel={() => setDismissOpen(false)}
        />
      </div>
    </AppShell>
  );
}

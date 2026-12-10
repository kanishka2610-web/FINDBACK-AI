import { ArrowRight, MapPin, Clock, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { MatchCandidate } from '@/types/match';
import { StatusBadge } from '@/components/common/StatusBadge';

interface MatchScoreCardProps {
  match: MatchCandidate;
}

export function MatchScoreCard({ match }: MatchScoreCardProps) {
  const scorePercent = Math.round(match.overallScore * 100);

  return (
    <article className="surface-card rounded-2xl p-5 transition-all hover:shadow-md">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <div
            className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl bg-violet-50 text-violet-700 ring-1 ring-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:ring-violet-800"
            aria-label={`AI match score ${scorePercent} percent`}
          >
            <span className="font-mono-tabular text-xl font-bold leading-none">
              {scorePercent}%
            </span>
            <span className="mt-1 text-[10px] font-semibold tracking-wider uppercase">
              Match
            </span>
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={match.confidenceTier} />
              <StatusBadge status={match.status} />
            </div>
            <h3 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
              {match.foundItem.title}
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                {match.distanceKm.toFixed(2)} km apart
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                +{match.timeDeltaHours.toFixed(1)}h delta
              </span>
            </div>
          </div>
        </div>

        <Link
          to={`/matches/${match.id}`}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 focus-visible:outline-none"
        >
          Review Match
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-4 dark:bg-slate-800/70">
        {(
          [
            ['CLIP Visual', match.breakdown.visual],
            ['Gemini Semantic', match.breakdown.semantic],
            ['Geo Proximity', match.breakdown.geo],
            ['Time Alignment', match.breakdown.temporal],
          ] as const
        ).map(([label, val]) => (
          <div key={label}>
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
              <span>{label}</span>
              <span className="font-mono-tabular font-semibold">
                {Math.round(val * 100)}%
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
              <div
                className="h-full rounded-full bg-violet-600 dark:bg-violet-400"
                style={{ width: `${Math.round(val * 100)}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {match.aiRationale[0] && (
        <p className="mt-3 flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
          <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-600 dark:text-violet-400" aria-hidden="true" />
          <span>{match.aiRationale[0]}</span>
        </p>
      )}
    </article>
  );
}

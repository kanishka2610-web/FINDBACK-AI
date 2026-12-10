import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BellRing,
  CheckCircle2,
  Compass,
  Lock,
  MapPinned,
  ScanSearch,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { StatusBadge } from '@/components/common/StatusBadge';
import { useAuth } from '@/contexts/AuthContext';
import { useAuthPrompt } from '@/context/AuthPromptContext';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { itemsService } from '@/services/itemsService';
import type { PlatformStats } from '@/types/common';

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Find & Report',
    description:
      'Post lost or found items with photos, OpenStreetMap pins, and private clues known only to you.',
    icon: Compass,
  },
  {
    step: '02',
    title: 'AI Multimodal Match',
    description:
      'CLIP visual embeddings and Gemini semantic reasoning compare photos, marks, distance, and timing.',
    icon: ScanSearch,
  },
  {
    step: '03',
    title: 'Verify Ownership',
    description:
      'Our Verification Agent asks non-leading private questions—never exposing finder secrets publicly.',
    icon: Lock,
  },
  {
    step: '04',
    title: 'Instant Notify',
    description:
      'Receive real-time push and in-app updates whenever high-confidence matches or reviews occur.',
    icon: BellRing,
  },
  {
    step: '05',
    title: 'Safe Recover',
    description:
      'Coordinate a meetup at a verified public safe-exchange zone and confirm recovery with a handover PIN.',
    icon: CheckCircle2,
  },
];

const FEATURES = [
  {
    title: 'CLIP + Gemini Multimodal Engine',
    description:
      'Matches belongings even when photos differ in lighting or angle, backed by explainable score breakdowns.',
    icon: Sparkles,
  },
  {
    title: 'Zero-Leakage Private Clues',
    description:
      'Hidden identifiers stay isolated from public browse feeds so impostors cannot guess their way into claims.',
    icon: ShieldCheck,
  },
  {
    title: 'Geospatial & Temporal Context',
    description:
      'Interactive OpenStreetMap pinning with privacy-aware fuzzy radii and realistic time-window filtering.',
    icon: MapPinned,
  },
  {
    title: 'Agentic Anti-Fraud Triage',
    description:
      'Autonomous adjudication scores semantic answer equivalence, flags suspicious claim bursts, and escalates disputes.',
    icon: Lock,
  },
];

const DEMO_TESTIMONIALS = [
  {
    quote:
      'The verification questions asked about the sticker inside my headphone case without revealing it—I felt completely safe claiming them.',
    author: 'Alex R.',
    context: 'Campus Member (Sample Story)',
  },
  {
    quote:
      'Reporting a found wallet took under a minute, and I never had to share my phone number until ownership was verified.',
    author: 'Samir P.',
    context: 'Community Finder (Sample Story)',
  },
];

export function LandingPage() {
  useDocumentTitle('Home');
  const { user } = useAuth();
  const { requireAuth } = useAuthPrompt();
  const [stats, setStats] = useState<PlatformStats | null>(null);

  useEffect(() => {
    let active = true;
    void itemsService.getPublicStats().then((res) => {
      if (active) setStats(res);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <AppShell withSidebar={false}>
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-gradient-to-b from-blue-50/70 via-white to-white py-16 sm:py-24 dark:border-slate-800 dark:from-slate-900 dark:via-slate-950 dark:to-slate-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-blue-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-blue-700 shadow-xs dark:border-blue-900 dark:bg-slate-900 dark:text-blue-300">
              <Sparkles className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" aria-hidden="true" />
              <span>CLIP Visual Embeddings &bull; Gemini Agentic Verification</span>
            </div>

            <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl lg:text-6xl dark:text-white">
              Lost something? Let&apos;s bring it back.
            </h1>

            <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-300">
              FindBack AI connects lost and found reports using multimodal image similarity, location proximity,
              and private ownership verification—so belongings return to their rightful owners safely.
            </p>

            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-4">
              <Link
                to="/report/lost"
                onClick={(e) => {
                  if (!user) {
                    e.preventDefault();
                    requireAuth({
                      redirectTo: '/report/lost',
                      actionTitle: 'Report Lost Item',
                    });
                  }
                }}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 focus-visible:outline-none sm:w-auto"
              >
                Report Lost Item
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to="/report/found"
                onClick={(e) => {
                  if (!user) {
                    e.preventDefault();
                    requireAuth({
                      redirectTo: '/report/found',
                      actionTitle: 'Report Found Item',
                    });
                  }
                }}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-900 shadow-xs transition-colors hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none sm:w-auto dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
              >
                Report Found Item
              </Link>
            </div>

            <div className="mt-5 flex items-center justify-center gap-4 text-xs text-slate-500 dark:text-slate-400">
              <Link to="/browse" className="font-medium text-blue-600 hover:underline dark:text-blue-400">
                Browse active items on map &rarr;
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Live / Transparent Platform Statistics */}
      <section aria-labelledby="stats-heading" className="border-b border-slate-200 bg-white py-12 dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="stats-heading" className="text-lg font-semibold text-slate-900 dark:text-white">
                Platform Telemetry
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {stats?.isLiveBackend
                  ? 'Live counts aggregated directly from Cloud Firestore.'
                  : 'Connect your FastAPI + Firestore backend to populate real-time community counters. No synthetic figures are shown as live data.'}
              </p>
            </div>
            <StatusBadge
              status={stats?.isLiveBackend ? 'active' : 'open'}
              label={stats?.isLiveBackend ? 'Live Backend Connected' : 'Awaiting Live Backend'}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                label: 'Active Lost Reports',
                value: stats?.isLiveBackend ? String(stats.activeLostCount) : '—',
              },
              {
                label: 'Active Found Reports',
                value: stats?.isLiveBackend ? String(stats.activeFoundCount) : '—',
              },
              {
                label: 'Verified Recoveries',
                value: stats?.isLiveBackend ? String(stats.verifiedRecoveriesCount) : '—',
              },
              {
                label: 'Median Match Time',
                value:
                  stats?.isLiveBackend && stats.medianMatchHours !== null
                    ? `${stats.medianMatchHours}h`
                    : '—',
              },
            ].map((metric) => (
              <div key={metric.label} className="surface-card rounded-2xl p-5">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {metric.label}
                </p>
                <p className="font-mono-tabular mt-2 text-3xl font-bold text-slate-900 dark:text-white">
                  {metric.value}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section aria-labelledby="how-it-works-heading" className="py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2
              id="how-it-works-heading"
              className="text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white"
            >
              How the 5-stage agentic workflow works
            </h2>
            <p className="mt-2 text-sm text-slate-600 sm:text-base dark:text-slate-300">
              Every report flows through automated enrichment, multimodal matching, and privacy-preserving verification.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-5">
            {WORKFLOW_STEPS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.step} className="surface-card flex flex-col rounded-2xl p-5">
                  <div className="flex items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="font-mono-tabular text-xs font-bold text-slate-400">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {item.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Features */}
      <section
        aria-labelledby="features-heading"
        className="border-t border-slate-200 bg-white py-16 sm:py-20 dark:border-slate-800 dark:bg-slate-950"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2
              id="features-heading"
              className="text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white"
            >
              Built for accuracy, privacy, and trust
            </h2>
            <p className="mt-2 text-sm text-slate-600 sm:text-base dark:text-slate-300">
              Designed from the ground up to prevent false claims while making genuine recoveries effortless.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div key={feat.title} className="surface-card flex gap-4 rounded-2xl p-6">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                    <Icon className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      {feat.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      {feat.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Demo Testimonials (Explicitly Marked) */}
      <section aria-labelledby="demo-stories-heading" className="py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="demo-stories-heading"
              className="text-xl font-bold text-slate-900 dark:text-white"
            >
              Experience Walkthrough Stories
            </h2>
            <StatusBadge status="demo" label="Demo Preview Content" />
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
            {DEMO_TESTIMONIALS.map((item) => (
              <blockquote key={item.author} className="surface-card rounded-2xl p-6">
                <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                  &ldquo;{item.quote}&rdquo;
                </p>
                <footer className="mt-4 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {item.author}
                  </span>
                  <span>{item.context}</span>
                </footer>
              </blockquote>
            ))}
          </div>
        </div>
      </section>
    </AppShell>
  );
}

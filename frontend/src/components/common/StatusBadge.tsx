import {
  CheckCircle2,
  Clock,
  Flag,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Archive,
} from 'lucide-react';
import type { ItemStatus, ItemType } from '@/types/item';
import type { MatchConfidenceTier, MatchStatus } from '@/types/match';
import type { VerificationStatus } from '@/types/verification';

type BadgeVariant =
  | ItemStatus
  | ItemType
  | MatchStatus
  | VerificationStatus
  | MatchConfidenceTier
  | 'demo'
  | 'active'
  | 'suspended';

interface StatusBadgeProps {
  status: BadgeVariant;
  label?: string;
  className?: string;
}

const STATUS_CONFIG: Record<
  BadgeVariant,
  { text: string; classes: string; icon: typeof Sparkles }
> = {
  lost: {
    text: 'Lost Item',
    classes:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    icon: Search,
  },
  found: {
    text: 'Found Item',
    classes:
      'bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-800',
    icon: Sparkles,
  },
  open: {
    text: 'Open',
    classes:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
    icon: Clock,
  },
  matching: {
    text: 'AI Matching',
    classes:
      'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
    icon: Sparkles,
  },
  pending_review: {
    text: 'Candidate Match',
    classes:
      'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
    icon: Sparkles,
  },
  verification_pending: {
    text: 'Verification Pending',
    classes:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    icon: ShieldAlert,
  },
  challenge_ready: {
    text: 'Questions Ready',
    classes:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    icon: ShieldAlert,
  },
  submitted: {
    text: 'Under Review',
    classes:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
    icon: Clock,
  },
  finder_review: {
    text: 'Finder Review',
    classes:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    icon: Clock,
  },
  auto_verified: {
    text: 'AI Verified',
    classes:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    icon: ShieldCheck,
  },
  approved: {
    text: 'Verified Owner',
    classes:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    icon: ShieldCheck,
  },
  verified: {
    text: 'Verified',
    classes:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    icon: ShieldCheck,
  },
  handover_scheduled: {
    text: 'Handover Scheduled',
    classes:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
    icon: Clock,
  },
  recovered: {
    text: 'Recovered',
    classes:
      'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-900/70 dark:text-emerald-200 dark:border-emerald-700',
    icon: CheckCircle2,
  },
  disputed: {
    text: 'Disputed',
    classes:
      'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800',
    icon: Flag,
  },
  rejected: {
    text: 'Rejected',
    classes:
      'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800',
    icon: ShieldAlert,
  },
  flagged: {
    text: 'Flagged',
    classes:
      'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800',
    icon: Flag,
  },
  dismissed: {
    text: 'Dismissed',
    classes:
      'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    icon: Archive,
  },
  archived: {
    text: 'Archived',
    classes:
      'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    icon: Archive,
  },
  high: {
    text: 'High Confidence',
    classes:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    icon: Sparkles,
  },
  medium: {
    text: 'Possible Match',
    classes:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    icon: Sparkles,
  },
  low: {
    text: 'Low Confidence',
    classes:
      'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    icon: Clock,
  },
  demo: {
    text: 'Demo Preview',
    classes:
      'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
    icon: Sparkles,
  },
  active: {
    text: 'Active',
    classes:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    icon: CheckCircle2,
  },
  suspended: {
    text: 'Suspended',
    classes:
      'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800',
    icon: ShieldAlert,
  },
};

export function StatusBadge({ status, label, className = '' }: StatusBadgeProps) {
  const cfg = STATUS_CONFIG[status];
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${cfg.classes} ${className}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label ?? cfg.text}</span>
    </span>
  );
}

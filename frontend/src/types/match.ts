import type { ItemReport } from './item';

export type MatchConfidenceTier = 'high' | 'medium' | 'low';

export type MatchStatus =
  | 'pending_review'
  | 'verification_pending'
  | 'verified'
  | 'recovered'
  | 'dismissed';

export interface MatchScoreBreakdown {
  visual: number;
  semantic: number;
  geo: number;
  temporal: number;
}

export interface MatchCandidate {
  id: string;
  lostItemId: string;
  foundItemId: string;
  lostItem: ItemReport;
  foundItem: ItemReport;
  overallScore: number;
  confidenceTier: MatchConfidenceTier;
  breakdown: MatchScoreBreakdown;
  distanceKm: number;
  timeDeltaHours: number;
  aiRationale: string[];
  status: MatchStatus;
  verificationCaseId?: string;
  createdAt: string;
}

import type { Coordinates } from './common';

export type VerificationStatus =
  | 'challenge_ready'
  | 'submitted'
  | 'auto_verified'
  | 'finder_review'
  | 'approved'
  | 'disputed'
  | 'rejected'
  | 'handover_scheduled'
  | 'recovered';

export interface VerificationQuestion {
  id: string;
  questionText: string;
  category: 'contents' | 'distinctive_mark' | 'visual_detail' | 'purchase_history';
  hint?: string;
}

export interface VerificationAnswer {
  questionId: string;
  response: string;
  aiMatchScore?: number;
}

export interface HandoverPlan {
  safeZoneName: string;
  safeZoneCoords: Coordinates;
  scheduledAt: string;
  confirmationPinPreview?: string;
  claimantConfirmed: boolean;
  finderConfirmed: boolean;
  claimantConsent?: boolean;
  finderConsent?: boolean;
  contactUnlocked?: boolean;
}

export interface VerificationCase {
  id: string;
  matchId: string;
  itemTitle: string;
  lostItemId: string;
  foundItemId: string;
  claimantUid: string;
  finderUid: string;
  status: VerificationStatus;
  attemptCount: number;
  maxAttempts: number;
  questions: VerificationQuestion[];
  answers: VerificationAnswer[];
  evidenceNames: string[];
  ownershipConfidence?: number;
  fraudRiskScore?: number;
  aiSummary?: string;
  handover?: HandoverPlan;
  updatedAt: string;
}

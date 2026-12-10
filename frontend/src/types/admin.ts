import type { ItemStatus } from './item';
import type { AccountStatus, UserRole } from './user';

export interface SuspiciousActivityItem {
  id: string;
  targetType: 'report' | 'claim' | 'user';
  targetId: string;
  subjectLabel: string;
  reason: string;
  riskScore: number;
  detectedAt: string;
  status: 'open' | 'resolved' | 'dismissed';
}

export interface DisputeCase {
  id: string;
  verificationCaseId: string;
  itemTitle: string;
  claimantName: string;
  finderName: string;
  reason: string;
  status: 'open' | 'under_review' | 'resolved';
  createdAt: string;
}

export interface AdminUserSummary {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  status: AccountStatus;
  reportsCount: number;
  trustScore: number;
  createdAt: string;
}

export interface AdminReportRow {
  id: string;
  title: string;
  type: 'lost' | 'found';
  category: string;
  reporterDisplayName: string;
  status: ItemStatus;
  riskScore: number;
  createdAt: string;
}

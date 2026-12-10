import { env, isFirebaseConfigured } from '@/config/env';
import {
  DEMO_ADMIN_DISPUTES,
  DEMO_ADMIN_FLAGS,
  DEMO_ADMIN_REPORTS,
  DEMO_ADMIN_USERS,
} from '@/data/demoPreviewData';
import type {
  AdminReportRow,
  AdminUserSummary,
  DisputeCase,
  SuspiciousActivityItem,
} from '@/types/admin';
import type { AccountStatus } from '@/types/user';
import { apiRequest } from './apiClient';

function useLiveAdminApi(): boolean {
  return isFirebaseConfigured || env.useLiveBackend;
}

export const adminService = {
  async listReports(): Promise<AdminReportRow[]> {
    if (useLiveAdminApi()) {
      return apiRequest<AdminReportRow[]>('/admin/reports');
    }
    return [...DEMO_ADMIN_REPORTS];
  },

  async moderateReport(reportId: string, status: 'open' | 'flagged' | 'archived'): Promise<void> {
    if (useLiveAdminApi()) {
      await apiRequest(`/admin/reports/${reportId}/moderate`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
    }
  },

  async listSuspiciousFlags(): Promise<SuspiciousActivityItem[]> {
    if (useLiveAdminApi()) {
      const logs = await apiRequest<
        Array<{ id: string; action: string; target_id: string; created_at: string }>
      >('/admin/audit-logs');
      return logs
        .filter((l) => l.action.includes('rate_limited') || l.action.includes('disputed'))
        .map((l) => ({
          id: l.id,
          targetType: 'claim' as const,
          targetId: l.target_id,
          subjectLabel: l.action,
          reason: `Security audit event recorded for ${l.target_id}`,
          riskScore: 0.75,
          detectedAt: l.created_at,
          status: 'open' as const,
        }));
    }
    return [...DEMO_ADMIN_FLAGS];
  },

  async listDisputes(): Promise<DisputeCase[]> {
    if (useLiveAdminApi()) {
      const raw = await apiRequest<
        Array<{
          id: string;
          recovery_case_id: string;
          opened_by_uid: string;
          reason: string;
          status: 'open' | 'under_review' | 'resolved';
          created_at: string;
        }>
      >('/admin/disputes');
      return raw.map((d) => ({
        id: d.id,
        verificationCaseId: d.recovery_case_id,
        itemTitle: `Case ${d.recovery_case_id}`,
        claimantName: d.opened_by_uid,
        finderName: 'Counterpart',
        reason: d.reason,
        status: d.status,
        createdAt: d.created_at,
      }));
    }
    return [...DEMO_ADMIN_DISPUTES];
  },

  async resolveDispute(disputeId: string): Promise<void> {
    if (useLiveAdminApi()) {
      await apiRequest(`/admin/disputes/${disputeId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ resolution: 'resolved', note: 'Resolved by administrator' }),
      });
    }
  },

  async listUsers(): Promise<AdminUserSummary[]> {
    if (useLiveAdminApi()) {
      const raw = await apiRequest<
        Array<{
          uid: string;
          full_name: string;
          email: string;
          role: 'user' | 'admin';
          status?: AccountStatus;
          trust_score?: number;
          created_at: string;
        }>
      >('/admin/users');
      return raw.map((u) => ({
        uid: u.uid,
        displayName: u.full_name || u.email,
        email: u.email,
        role: u.role,
        status: u.status ?? 'active',
        reportsCount: 0,
        trustScore: u.trust_score ?? 90,
        createdAt: u.created_at,
      }));
    }
    return [...DEMO_ADMIN_USERS];
  },

  async toggleUserStatus(uid: string, nextStatus: AccountStatus): Promise<void> {
    if (useLiveAdminApi()) {
      await apiRequest<void>(`/admin/users/${uid}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
    }
  },
};

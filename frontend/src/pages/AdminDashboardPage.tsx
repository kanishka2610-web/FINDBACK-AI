import { useEffect, useState } from 'react';
import { Flag, ShieldAlert, Users, FileCheck2, Scale } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { StatusBadge } from '@/components/common/StatusBadge';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { useToast } from '@/context/ToastContext';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { adminService } from '@/services/adminService';
import type {
  AdminReportRow,
  AdminUserSummary,
  DisputeCase,
  SuspiciousActivityItem,
} from '@/types/admin';

type AdminTab = 'reports' | 'suspicious' | 'disputes' | 'users' | 'recoveries';

export function AdminDashboardPage() {
  useDocumentTitle('Admin Dashboard');
  const { showToast } = useToast();

  const [tab, setTab] = useState<AdminTab>('reports');
  const [reports, setReports] = useState<AdminReportRow[]>([]);
  const [flags, setFlags] = useState<SuspiciousActivityItem[]>([]);
  const [disputes, setDisputes] = useState<DisputeCase[]>([]);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      adminService.listReports(),
      adminService.listSuspiciousFlags(),
      adminService.listDisputes(),
      adminService.listUsers(),
    ])
      .then(([r, f, d, u]) => {
        if (!active) return;
        setReports(r);
        setFlags(f);
        setDisputes(d);
        setUsers(u);
      })
      .catch((err) => {
        if (!active) return;
        showToast(
          'Unable to load admin console',
          err instanceof Error ? err.message : 'Check admin permissions and retry.',
          'error'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [showToast]);

  const handleResolveFlag = (id: string) => {
    setFlags((prev) => prev.map((f) => (f.id === id ? { ...f, status: 'resolved' } : f)));
    showToast('Flag resolved', `Security alert ${id} marked resolved.`, 'success');
  };

  const handleResolveDispute = async (id: string) => {
    try {
      await adminService.resolveDispute(id);
      setDisputes((prev) => prev.map((d) => (d.id === id ? { ...d, status: 'resolved' } : d)));
      showToast('Dispute adjudicated', `Case ${id} resolved.`, 'success');
    } catch (err) {
      showToast(
        'Dispute update failed',
        err instanceof Error ? err.message : 'Unable to resolve dispute.',
        'error'
      );
    }
  };

  const handleToggleUser = async (uid: string, current: 'active' | 'suspended') => {
    const next = current === 'active' ? 'suspended' : 'active';
    try {
      await adminService.toggleUserStatus(uid, next);
      setUsers((prev) => prev.map((u) => (u.uid === uid ? { ...u, status: next } : u)));
      showToast(`User ${next}`, `Updated account ${uid} to ${next}.`, 'info');
    } catch (err) {
      showToast(
        'User update failed',
        err instanceof Error ? err.message : 'Unable to update user status.',
        'error'
      );
    }
  };

  const handleModerateReport = async (id: string, nextStatus: 'flagged' | 'open') => {
    try {
      await adminService.moderateReport(id, nextStatus);
      setReports((prev) => prev.map((r) => (r.id === id ? { ...r, status: nextStatus } : r)));
      showToast(
        nextStatus === 'flagged' ? 'Report flagged' : 'Report restored',
        `Report ${id} updated to ${nextStatus}.`,
        'info'
      );
    } catch (err) {
      showToast(
        'Moderation failed',
        err instanceof Error ? err.message : 'Unable to moderate report.',
        'error'
      );
    }
  };

  const recoveryCases = reports.filter((r) => r.status === 'recovered' || r.status === 'verification_pending');

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
            Admin &amp; Trust Console
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Moderate reports, triage suspicious activity, adjudicate verification disputes, and audit recoveries.
          </p>
        </div>

        {/* Overview KPIs */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Tracked Reports', value: reports.length, icon: FileCheck2 },
            { label: 'Open Security Flags', value: flags.filter((f) => f.status === 'open').length, icon: ShieldAlert },
            { label: 'Active Disputes', value: disputes.filter((d) => d.status !== 'resolved').length, icon: Scale },
            { label: 'Managed Users', value: users.length, icon: Users },
          ].map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div key={kpi.label} className="surface-card rounded-2xl p-5">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>{kpi.label}</span>
                  <Icon className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                </div>
                <p className="font-mono-tabular mt-2 text-3xl font-bold text-slate-900 dark:text-white">
                  {kpi.value}
                </p>
              </div>
            );
          })}
        </div>

        {/* Navigation Tabs */}
        <div role="tablist" aria-label="Admin sections" className="flex flex-wrap gap-2">
          {(
            [
              ['reports', 'Manage Reports'],
              ['suspicious', 'Suspicious Activity'],
              ['disputes', 'Disputes'],
              ['users', 'Manage Users'],
              ['recoveries', 'Recovery Cases'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`min-h-10 rounded-xl border px-4 text-xs font-semibold transition-colors ${
                tab === key
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {loading ? (
          <LoadingSkeleton variant="list" count={4} />
        ) : (
          <div className="surface-card overflow-hidden rounded-2xl">
            {tab === 'reports' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-900">
                    <tr>
                      <th className="px-4 py-3">Item</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Reporter</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Risk</th>
                      <th className="px-4 py-3">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {reports.map((row) => (
                      <tr key={row.id}>
                        <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                          {row.title}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={row.type} />
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                          {row.reporterDisplayName}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={row.status} />
                        </td>
                        <td className="font-mono-tabular px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                          {Math.round(row.riskScore * 100)}%
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() =>
                              void handleModerateReport(
                                row.id,
                                row.status === 'flagged' ? 'open' : 'flagged'
                              )
                            }
                            className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                          >
                            {row.status === 'flagged' ? 'Restore' : 'Flag'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'suspicious' && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {flags.map((flag) => (
                  <div key={flag.id} className="flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center">
                    <div>
                      <div className="flex items-center gap-2">
                        <Flag className="h-4 w-4 text-red-600" aria-hidden="true" />
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                          {flag.subjectLabel}
                        </h3>
                        <span className="font-mono-tabular rounded-md bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">
                          Risk {Math.round(flag.riskScore * 100)}%
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{flag.reason}</p>
                    </div>
                    <button
                      type="button"
                      disabled={flag.status === 'resolved'}
                      onClick={() => handleResolveFlag(flag.id)}
                      className="min-h-10 shrink-0 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white disabled:opacity-40 dark:bg-blue-600"
                    >
                      {flag.status === 'resolved' ? 'Resolved' : 'Mark Resolved'}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {tab === 'disputes' && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {disputes.map((dsp) => (
                  <div key={dsp.id} className="flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {dsp.itemTitle} ({dsp.claimantName} vs. {dsp.finderName})
                      </h3>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{dsp.reason}</p>
                    </div>
                    <button
                      type="button"
                      disabled={dsp.status === 'resolved'}
                      onClick={() => void handleResolveDispute(dsp.id)}
                      className="min-h-10 shrink-0 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white disabled:opacity-40"
                    >
                      {dsp.status === 'resolved' ? 'Resolved' : 'Approve & Close'}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {tab === 'users' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-900">
                    <tr>
                      <th className="px-4 py-3">User</th>
                      <th className="px-4 py-3">Trust Score</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {users.map((u) => (
                      <tr key={u.uid}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900 dark:text-white">{u.displayName}</p>
                          <p className="text-xs text-slate-500">{u.email}</p>
                        </td>
                        <td className="font-mono-tabular px-4 py-3 font-semibold">{u.trustScore}/100</td>
                        <td className="px-4 py-3">
                          <StatusBadge status={u.status} />
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => void handleToggleUser(u.uid, u.status)}
                            className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                          >
                            {u.status === 'active' ? 'Suspend' : 'Restore'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'recoveries' && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {recoveryCases.map((rc) => (
                  <div key={rc.id} className="flex items-center justify-between gap-4 p-5">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">{rc.title}</p>
                      <p className="text-xs text-slate-500">Reporter: {rc.reporterDisplayName}</p>
                    </div>
                    <StatusBadge status={rc.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}

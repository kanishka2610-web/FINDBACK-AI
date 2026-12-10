import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Archive,
  Bell,
  CheckCircle2,
  Compass,
  PlusCircle,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { ItemCard } from '@/components/items/ItemCard';
import { MatchScoreCard } from '@/components/matches/MatchScoreCard';
import { NotificationCard } from '@/components/notifications/NotificationCard';
import { WorkflowProgressPanel } from '@/components/workflows/WorkflowProgressPanel';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { itemsService } from '@/services/itemsService';
import { matchesService } from '@/services/matchesService';
import { notificationsService } from '@/services/notificationsService';
import { workflowsService } from '@/services/workflowsService';
import type { ItemReport } from '@/types/item';
import type { MatchCandidate } from '@/types/match';
import type { AppNotification } from '@/types/notification';
import type { AgenticWorkflowState } from '@/types/workflow';

export function DashboardPage() {
  useDocumentTitle('Dashboard');
  const { user } = useAuth();
  const { showToast } = useToast();
  const [myItems, setMyItems] = useState<ItemReport[]>([]);
  const [matches, setMatches] = useState<MatchCandidate[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [workflows, setWorkflows] = useState<AgenticWorkflowState[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<ItemReport | null>(null);

  useEffect(() => {
    if (!user) return;
    let active = true;
    Promise.all([
      itemsService.listMyItems(user.uid),
      matchesService.listMatches(),
      notificationsService.listNotifications(),
      workflowsService.listWorkflows(),
    ])
      .then(([itemsRes, matchesRes, notifRes, wfRes]) => {
        if (!active) return;
        setMyItems(itemsRes);
        setMatches(matchesRes.filter((m) => m.status !== 'dismissed'));
        setNotifications(notifRes);
        setWorkflows(wfRes);
      })
      .catch((err) => {
        if (!active) return;
        showToast(
          'Unable to load workspace data',
          err instanceof Error ? err.message : 'Please check your connection and retry.',
          'error'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const lostReports = myItems.filter((i) => i.type === 'lost');
  const foundReports = myItems.filter((i) => i.type === 'found');
  const recoveredCount = myItems.filter((i) => i.status === 'recovered').length;
  const unreadNotifs = notifications.filter((n) => !n.read);

  const handleMarkRead = async (id: string) => {
    try {
      await notificationsService.markAsRead(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    } catch (err) {
      showToast(
        'Action failed',
        err instanceof Error ? err.message : 'Unable to mark notification read.',
        'error'
      );
    }
  };

  const handleToggleArchive = async (item: ItemReport) => {
    const nextStatus = item.status === 'archived' ? 'open' : 'archived';
    try {
      const updated = await itemsService.updateReport(item.id, { status: nextStatus });
      setMyItems((prev) => prev.map((r) => (r.id === item.id ? updated : r)));
      showToast(
        nextStatus === 'archived' ? 'Report archived' : 'Report reopened',
        item.title,
        'info'
      );
    } catch (err) {
      showToast(
        'Update failed',
        err instanceof Error ? err.message : 'Unable to update report status.',
        'error'
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await itemsService.deleteReport(deleteTarget.id);
      setMyItems((prev) => prev.filter((r) => r.id !== deleteTarget.id));
      showToast('Report deleted', `${deleteTarget.title} removed permanently.`, 'info');
      setDeleteTarget(null);
    } catch (err) {
      showToast(
        'Delete failed',
        err instanceof Error ? err.message : 'Unable to delete report.',
        'error'
      );
    }
  };

  const handleApproveWorkflow = async (workflowId: string) => {
    try {
      const updated = await workflowsService.approveWorkflow(workflowId);
      setWorkflows((prev) => prev.map((w) => (w.id === workflowId ? updated : w)));
      showToast('Ownership approved', 'Recovery case opened cleanly.', 'success');
    } catch (err) {
      showToast(
        'Approval failed',
        err instanceof Error ? err.message : 'Unable to approve ownership.',
        'error'
      );
    }
  };

  const handleRejectWorkflow = async (workflowId: string, reason: string) => {
    try {
      const updated = await workflowsService.rejectWorkflow(workflowId, reason);
      setWorkflows((prev) => prev.map((w) => (w.id === workflowId ? updated : w)));
      showToast('Verification rejected', reason, 'info');
    } catch (err) {
      showToast(
        'Rejection failed',
        err instanceof Error ? err.message : 'Unable to reject verification.',
        'error'
      );
    }
  };

  const handleConfirmWorkflowRecovery = async (workflowId: string) => {
    try {
      const updated = await workflowsService.confirmRecovery(workflowId);
      setWorkflows((prev) => prev.map((w) => (w.id === workflowId ? updated : w)));
      showToast('Recovery confirmed', 'Item workflow closed as recovered.', 'success');
    } catch (err) {
      showToast(
        'Confirmation failed',
        err instanceof Error ? err.message : 'Unable to confirm recovery.',
        'error'
      );
    }
  };

  const handleRunMatching = async (item: ItemReport) => {
    try {
      const count = await matchesService.runMatching(item.id);
      const refreshed = await matchesService.listMatches();
      setMatches(refreshed.filter((m) => m.status !== 'dismissed'));
      showToast(
        'AI Matching Complete',
        `Found ${count} candidate match(es) for ${item.title}.`,
        'success'
      );
    } catch (err) {
      showToast(
        'Matching failed',
        err instanceof Error ? err.message : 'Unable to run AI matching right now.',
        'error'
      );
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
        {/* Header & Quick Actions */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
              Welcome back, {user?.displayName}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Monitor your lost &amp; found reports, AI match candidates, and active ownership verifications.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              to="/report/lost"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              Report Lost
            </Link>
            <Link
              to="/report/found"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
            >
              <Compass className="h-4 w-4" aria-hidden="true" />
              Report Found
            </Link>
          </div>
        </div>

        {/* Recovery Progress Summary */}
        {loading ? (
          <LoadingSkeleton variant="stats" count={4} />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'My Lost Reports', value: lostReports.length, icon: Search, tone: 'text-rose-600' },
              { label: 'My Found Reports', value: foundReports.length, icon: Compass, tone: 'text-cyan-600' },
              { label: 'AI Potential Matches', value: matches.length, icon: Sparkles, tone: 'text-violet-600' },
              { label: 'Recovered Items', value: recoveredCount, icon: CheckCircle2, tone: 'text-emerald-600' },
            ].map((stat) => {
              const Icon = stat.icon;
              return (
                <div key={stat.label} className="surface-card rounded-2xl p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {stat.label}
                    </span>
                    <Icon className={`h-4 w-4 ${stat.tone}`} aria-hidden="true" />
                  </div>
                  <p className="font-mono-tabular mt-2 text-3xl font-bold text-slate-900 dark:text-white">
                    {stat.value}
                  </p>
                </div>
              );
            })}
          </div>
        )}

        {/* Agentic Recovery Workflows */}
        {workflows.length > 0 && (
          <section aria-labelledby="dash-workflows-heading" className="space-y-4">
            <h2 id="dash-workflows-heading" className="text-lg font-semibold text-slate-900 dark:text-white">
              Agentic Recovery Workflows
            </h2>
            <div className="space-y-4">
              {workflows.map((wf) => (
                <WorkflowProgressPanel
                  key={wf.id}
                  workflow={wf}
                  canApprove={user?.role === 'admin' || user?.uid === wf.finder_uid}
                  onApprove={handleApproveWorkflow}
                  onReject={handleRejectWorkflow}
                  onConfirmRecovery={handleConfirmWorkflowRecovery}
                />
              ))}
            </div>
          </section>
        )}

        {/* Potential Matches */}
        <section aria-labelledby="dash-matches-heading" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 id="dash-matches-heading" className="text-lg font-semibold text-slate-900 dark:text-white">
              Potential AI Matches
            </h2>
            <Link
              to="/verification"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Go to Verification Center
            </Link>
          </div>

          {loading ? (
            <LoadingSkeleton variant="list" count={2} />
          ) : matches.length === 0 ? (
            <EmptyState
              title="No match candidates yet"
              description="Our AI matching engine continuously scans newly reported items against your reports."
              action={
                <Link
                  to="/browse"
                  className="inline-flex min-h-10 items-center rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white"
                >
                  Browse Public Reports
                </Link>
              }
            />
          ) : (
            <div className="space-y-4">
              {matches.map((match) => (
                <MatchScoreCard key={match.id} match={match} />
              ))}
            </div>
          )}
        </section>

        {/* Recent Notifications */}
        <section aria-labelledby="dash-notifs-heading" className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <h2 id="dash-notifs-heading" className="text-lg font-semibold text-slate-900 dark:text-white">
                Recent Notifications ({unreadNotifs.length} unread)
              </h2>
            </div>
            <Link
              to="/notifications"
              className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
            >
              View all
            </Link>
          </div>

          {notifications.length === 0 ? (
            <EmptyState
              title="All caught up"
              description="You will be alerted here when AI detects a match or verification status changes."
            />
          ) : (
            <div className="space-y-3">
              {notifications.slice(0, 2).map((n) => (
                <NotificationCard key={n.id} notification={n} onMarkRead={(id) => void handleMarkRead(id)} />
              ))}
            </div>
          )}
        </section>

        {/* My Lost & Found Reports */}
        <section aria-labelledby="dash-reports-heading" className="space-y-4">
          <h2 id="dash-reports-heading" className="text-lg font-semibold text-slate-900 dark:text-white">
            My Lost &amp; Found Reports
          </h2>
          {loading ? (
            <LoadingSkeleton variant="card" count={3} />
          ) : myItems.length === 0 ? (
            <EmptyState
              title="No active reports"
              description="Submit a lost or found item report so FindBack AI can start matching."
            />
          ) : (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {myItems.map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  actionSlot={
                    <div className="flex w-full gap-2">
                      <button
                        type="button"
                        onClick={() => void handleRunMatching(item)}
                        className="inline-flex min-h-10 items-center justify-center gap-1 rounded-xl bg-violet-600 px-3 text-xs font-semibold text-white hover:bg-violet-700"
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        Match
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleArchive(item)}
                        className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                        {item.status === 'archived' ? 'Reopen' : 'Archive'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(item)}
                        aria-label={`Delete ${item.title}`}
                        className="inline-flex min-h-10 items-center justify-center rounded-xl border border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  }
                />
              ))}
            </div>
          )}
        </section>

        <ConfirmationModal
          open={Boolean(deleteTarget)}
          title="Delete this report permanently?"
          description={`"${deleteTarget?.title ?? ''}" and its private clues will be removed permanently.`}
          confirmLabel="Delete Report"
          tone="danger"
          onConfirm={() => void handleConfirmDelete()}
          onCancel={() => setDeleteTarget(null)}
        />
      </div>
    </AppShell>
  );
}

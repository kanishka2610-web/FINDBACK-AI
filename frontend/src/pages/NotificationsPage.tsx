import { useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { NotificationCard } from '@/components/notifications/NotificationCard';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { EmptyState } from '@/components/common/EmptyState';
import { useToast } from '@/context/ToastContext';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { notificationsService } from '@/services/notificationsService';
import type { AppNotification, NotificationType } from '@/types/notification';

export function NotificationsPage() {
  useDocumentTitle('Notifications');
  const { showToast } = useToast();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [filter, setFilter] = useState<NotificationType | 'all'>('all');
  const [loading, setLoading] = useState(true);
  const pushSupported = typeof Notification !== 'undefined' && Notification.permission === 'granted';

  useEffect(() => {
    let active = true;
    void notificationsService
      .listNotifications()
      .then((res) => {
        if (active) setNotifications(res);
      })
      .catch((err) => {
        if (!active) return;
        showToast(
          'Unable to load notifications',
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
  }, [showToast]);

  const handleMarkRead = async (id: string) => {
    try {
      await notificationsService.markAsRead(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    } catch (err) {
      showToast(
        'Action failed',
        err instanceof Error ? err.message : 'Could not update notification status.',
        'error'
      );
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationsService.markAllRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      showToast('All notifications marked read', undefined, 'success');
    } catch (err) {
      showToast(
        'Action failed',
        err instanceof Error ? err.message : 'Could not mark notifications read.',
        'error'
      );
    }
  };

  const visible = notifications.filter((n) => (filter === 'all' ? true : n.type === filter));

  return (
    <AppShell>
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
              <Bell className="h-6 w-6 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              Notifications
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Match discoveries, verification updates, and safe recovery milestones.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleMarkAllRead()}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <CheckCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            Mark All Read
          </button>
        </div>

        <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
          {pushSupported
            ? 'Browser push alerts (FCM) are active alongside your in-app Notification Center.'
            : 'Browser push alerts are currently disabled or unavailable. All match, verification, and recovery updates remain accessible here in your in-app Notification Center.'}
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              ['all', 'All'],
              ['match_found', 'Match Alerts'],
              ['verification_update', 'Verification Updates'],
              ['recovery_update', 'Recovery Updates'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              aria-pressed={filter === val}
              onClick={() => setFilter(val)}
              className={`min-h-11 rounded-full border px-4 text-xs font-semibold transition-colors ${
                filter === val
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {loading ? (
          <LoadingSkeleton variant="list" count={3} />
        ) : visible.length === 0 ? (
          <EmptyState
            title="No notifications in this category"
            description="When AI matches or verification actions occur, updates appear here immediately."
          />
        ) : (
          <div className="space-y-3">
            {visible.map((notif) => (
              <NotificationCard
                key={notif.id}
                notification={notif}
                onMarkRead={(id) => void handleMarkRead(id)}
              />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}

import { Bell, Check, ShieldCheck, Sparkles, AlertTriangle, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { AppNotification, NotificationType } from '@/types/notification';

interface NotificationCardProps {
  notification: AppNotification;
  onMarkRead: (id: string) => void;
}

const ICON_BY_TYPE: Record<NotificationType, typeof Bell> = {
  match_found: Sparkles,
  verification_update: ShieldCheck,
  recovery_update: Check,
  security_alert: AlertTriangle,
};

export function NotificationCard({ notification, onMarkRead }: NotificationCardProps) {
  const Icon = ICON_BY_TYPE[notification.type];

  return (
    <article
      className={`surface-card flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between ${
        !notification.read ? 'border-l-4 border-l-blue-600 dark:border-l-blue-400' : ''
      }`}
    >
      <div className="flex items-start gap-3.5">
        <div
          className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
            notification.type === 'match_found'
              ? 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300'
              : notification.type === 'recovery_update'
                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                : notification.type === 'security_alert'
                  ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                  : 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
          }`}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>

        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {notification.title}
            </h3>
            {!notification.read && (
              <span className="inline-block h-2 w-2 rounded-full bg-blue-600 dark:bg-blue-400" aria-label="Unread" />
            )}
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{notification.body}</p>
          <p className="mt-1.5 text-xs text-slate-400">
            {new Date(notification.createdAt).toLocaleString()}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 self-end sm:self-center">
        {!notification.read && (
          <button
            type="button"
            onClick={() => onMarkRead(notification.id)}
            className="min-h-10 rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Mark Read
          </button>
        )}
        <Link
          to={notification.relatedPath}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none dark:bg-blue-600 dark:hover:bg-blue-700"
        >
          Open
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

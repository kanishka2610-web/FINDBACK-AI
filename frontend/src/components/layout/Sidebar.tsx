import { NavLink } from 'react-router-dom';
import {
  Bell,
  Compass,
  LayoutDashboard,
  PlusCircle,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useAuthPrompt } from '@/context/AuthPromptContext';

const LINKS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/browse', label: 'Browse Items', icon: Search },
  { to: '/report/lost', label: 'Report Lost', icon: PlusCircle },
  { to: '/report/found', label: 'Report Found', icon: Compass },
  { to: '/matches/mat-901', label: 'Match Details', icon: Sparkles },
  { to: '/verification', label: 'Verification Center', icon: ShieldCheck },
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/settings', label: 'Profile & Settings', icon: Settings },
];

export function Sidebar() {
  const { user } = useAuth();
  const { requireAuth } = useAuthPrompt();

  return (
    <aside
      aria-label="Workspace sidebar"
      className="hidden w-64 shrink-0 border-r border-slate-200 bg-white/80 p-4 lg:block dark:border-slate-800 dark:bg-slate-950/80"
    >
      <div className="space-y-1">
        {LINKS.map((item) => {
          const Icon = item.icon;
          const requiresLogin = item.to !== '/browse';
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={(e) => {
                if (requiresLogin && !user) {
                  e.preventDefault();
                  requireAuth({ redirectTo: item.to, actionTitle: item.label });
                }
              }}
              className={({ isActive }) =>
                `flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none ${
                  isActive
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}

        {user?.role === 'admin' && (
          <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-800">
            <p className="mb-2 px-3 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Trust & Safety
            </p>
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                `flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none ${
                  isActive
                    ? 'bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white'
                }`
              }
            >
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Admin Dashboard</span>
            </NavLink>
          </div>
        )}
      </div>
    </aside>
  );
}

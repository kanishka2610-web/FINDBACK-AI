import { Compass, Home, PlusCircle, Search, User as UserIcon } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useAuthPrompt } from '@/context/AuthPromptContext';

export function MobileBottomNav() {
  const { user } = useAuth();
  const { requireAuth } = useAuthPrompt();

  const itemClass = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-12 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-medium transition-colors focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none ${
      isActive
        ? 'text-blue-600 dark:text-blue-400'
        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
    }`;

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/90 bg-white/95 backdrop-blur-md md:hidden dark:border-slate-800 dark:bg-slate-950/95"
    >
      <div className="mx-auto flex max-w-lg items-center justify-around gap-1 px-1.5 py-1">
        <NavLink to="/" end className={itemClass}>
          <Home className="h-5 w-5" aria-hidden="true" />
          <span>Home</span>
        </NavLink>

        <NavLink to="/browse" className={itemClass}>
          <Search className="h-5 w-5" aria-hidden="true" />
          <span>Browse</span>
        </NavLink>

        <NavLink
          to="/report/lost"
          onClick={(e) => {
            if (!user) {
              e.preventDefault();
              requireAuth({ redirectTo: '/report/lost', actionTitle: 'Report Lost Item' });
            }
          }}
          className={itemClass}
        >
          <PlusCircle className="h-5 w-5" aria-hidden="true" />
          <span>Lost</span>
        </NavLink>

        <NavLink
          to="/report/found"
          onClick={(e) => {
            if (!user) {
              e.preventDefault();
              requireAuth({ redirectTo: '/report/found', actionTitle: 'Report Found Item' });
            }
          }}
          className={itemClass}
        >
          <Compass className="h-5 w-5" aria-hidden="true" />
          <span>Found</span>
        </NavLink>

        <NavLink
          to={user ? '/dashboard' : '/auth'}
          className={itemClass}
          aria-label={user ? 'My Reports & Profile' : 'Login or Register'}
        >
          <UserIcon className="h-5 w-5" aria-hidden="true" />
          <span>{user ? 'Profile' : 'Sign In'}</span>
        </NavLink>
      </div>
    </nav>
  );
}

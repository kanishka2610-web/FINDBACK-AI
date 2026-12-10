import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Bell,
  Compass,
  Download,
  LogOut,
  Menu,
  Moon,
  PlusCircle,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useAuthPrompt } from '@/context/AuthPromptContext';
import { useTheme } from '@/context/ThemeContext';
import { usePwaInstall } from '@/hooks/usePwaInstall';

export function Navbar() {
  const { user, isDemoMode, logout } = useAuth();
  const { requireAuth } = useAuthPrompt();
  const { theme, toggleTheme } = useTheme();
  const { canInstall, promptInstall } = usePwaInstall();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none ${
      isActive
        ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
    }`;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/90">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {isDemoMode && (
        <div className="border-b border-violet-200 bg-violet-50 px-4 py-1.5 text-center text-xs font-medium text-violet-800 dark:border-violet-900 dark:bg-violet-950/60 dark:text-violet-200">
          Demo Preview Mode active — local sample items & verification flows are enabled until Firebase/FastAPI keys are configured.
        </div>
      )}

      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:h-16 sm:gap-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-4 lg:gap-6">
          <Link
            to="/"
            className="flex min-h-11 items-center gap-2 rounded-lg focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 text-white shadow-sm">
              <Compass className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="truncate font-['Space_Grotesk'] text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-white">
              FindBack <span className="text-blue-600 dark:text-blue-400">AI</span>
            </span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
            <NavLink to="/browse" className={navLinkClass}>
              Browse Items
            </NavLink>
            <NavLink
              to="/report/lost"
              onClick={(e) => {
                if (!user) {
                  e.preventDefault();
                  requireAuth({ redirectTo: '/report/lost', actionTitle: 'Report Lost Item' });
                }
              }}
              className={navLinkClass}
            >
              Report Lost
            </NavLink>
            <NavLink
              to="/report/found"
              onClick={(e) => {
                if (!user) {
                  e.preventDefault();
                  requireAuth({ redirectTo: '/report/found', actionTitle: 'Report Found Item' });
                }
              }}
              className={navLinkClass}
            >
              Report Found
            </NavLink>
            {user && (
              <>
                <NavLink to="/dashboard" className={navLinkClass}>
                  Dashboard
                </NavLink>
                <NavLink to="/verification" className={navLinkClass}>
                  Verification
                </NavLink>
                {user.role === 'admin' && (
                  <NavLink to="/admin" className={navLinkClass}>
                    Admin
                  </NavLink>
                )}
              </>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {canInstall && (
            <button
              type="button"
              onClick={() => void promptInstall()}
              aria-label="Install FindBack AI app"
              className="hidden min-h-11 items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-700 hover:bg-blue-100 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none sm:inline-flex dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Install App</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4 text-slate-700" aria-hidden="true" />
            )}
          </button>

          {user ? (
            <>
              <Link
                to="/notifications"
                aria-label="Notifications"
                className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to="/settings"
                className="hidden items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none sm:inline-flex dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span className="max-w-[130px] truncate">{user.displayName}</span>
              </Link>
              <button
                type="button"
                onClick={() => void handleLogout()}
                aria-label="Sign out"
                className="hidden h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-red-600 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none md:inline-flex dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-red-400"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Link
                to="/auth"
                className="inline-flex min-h-10 items-center rounded-xl px-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Sign in
              </Link>
              <Link
                to="/report/lost"
                onClick={(e) => {
                  e.preventDefault();
                  requireAuth({ redirectTo: '/report/lost', actionTitle: 'Report Lost Item' });
                }}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 focus-visible:outline-none"
              >
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                Report Item
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-slate-700 md:hidden dark:border-slate-700 dark:text-slate-200"
          >
            {mobileOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="border-t border-slate-200 bg-white px-4 py-4 md:hidden dark:border-slate-800 dark:bg-slate-950"
        >
          <div className="flex flex-col gap-1.5">
            <NavLink to="/" end onClick={() => setMobileOpen(false)} className={navLinkClass}>
              Home
            </NavLink>
            <NavLink to="/browse" onClick={() => setMobileOpen(false)} className={navLinkClass}>
              Browse Items
            </NavLink>
            <NavLink
              to="/report/lost"
              onClick={(e) => {
                setMobileOpen(false);
                if (!user) {
                  e.preventDefault();
                  requireAuth({ redirectTo: '/report/lost', actionTitle: 'Report Lost Item' });
                }
              }}
              className={navLinkClass}
            >
              Report Lost Item
            </NavLink>
            <NavLink
              to="/report/found"
              onClick={(e) => {
                setMobileOpen(false);
                if (!user) {
                  e.preventDefault();
                  requireAuth({ redirectTo: '/report/found', actionTitle: 'Report Found Item' });
                }
              }}
              className={navLinkClass}
            >
              Report Found Item
            </NavLink>
            {canInstall && (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  void promptInstall();
                }}
                className="mt-1 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 text-sm font-semibold text-blue-700 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Install FindBack AI App
              </button>
            )}
            {user ? (
              <>
                <NavLink to="/dashboard" onClick={() => setMobileOpen(false)} className={navLinkClass}>
                  My Reports &amp; Dashboard
                </NavLink>
                <NavLink to="/verification" onClick={() => setMobileOpen(false)} className={navLinkClass}>
                  Verification Center
                </NavLink>
                <NavLink to="/notifications" onClick={() => setMobileOpen(false)} className={navLinkClass}>
                  Notifications
                </NavLink>
                <NavLink to="/settings" onClick={() => setMobileOpen(false)} className={navLinkClass}>
                  Profile & Settings
                </NavLink>
                {user.role === 'admin' && (
                  <NavLink to="/admin" onClick={() => setMobileOpen(false)} className={navLinkClass}>
                    Admin Dashboard
                  </NavLink>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    void handleLogout();
                  }}
                  className="mt-2 min-h-11 rounded-xl border border-red-200 bg-red-50 px-3 text-left text-sm font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
                >
                  Sign out
                </button>
              </>
            ) : (
              <Link
                to="/auth"
                onClick={() => setMobileOpen(false)}
                className="mt-2 inline-flex min-h-11 items-center justify-center rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white"
              >
                Sign in / Create Account
              </Link>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}

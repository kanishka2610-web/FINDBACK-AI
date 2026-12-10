import { Link } from 'react-router-dom';
import { Compass, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useAuthPrompt } from '@/context/AuthPromptContext';

export function Footer() {
  const { user } = useAuth();
  const { requireAuth } = useAuthPrompt();
  return (
    <footer className="border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col items-start justify-between gap-8 md:flex-row md:items-center">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-violet-600 text-white">
                <Compass className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="font-['Space_Grotesk'] text-base font-bold text-slate-900 dark:text-white">
                FindBack AI
              </span>
            </div>
            <p className="mt-2 max-w-sm text-sm text-slate-600 dark:text-slate-400">
              Lost something? Let&apos;s bring it back. Multimodal AI matching paired with private ownership verification.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-sm text-slate-600 sm:gap-6 dark:text-slate-400">
            <Link to="/browse" className="inline-flex min-h-11 items-center hover:text-blue-600 dark:hover:text-blue-400">
              Browse Items
            </Link>
            <Link
              to="/report/lost"
              onClick={(e) => {
                if (!user) {
                  e.preventDefault();
                  requireAuth({ redirectTo: '/report/lost', actionTitle: 'Report Lost Item' });
                }
              }}
              className="inline-flex min-h-11 items-center hover:text-blue-600 dark:hover:text-blue-400"
            >
              Report Lost
            </Link>
            <Link
              to="/report/found"
              onClick={(e) => {
                if (!user) {
                  e.preventDefault();
                  requireAuth({ redirectTo: '/report/found', actionTitle: 'Report Found Item' });
                }
              }}
              className="inline-flex min-h-11 items-center hover:text-blue-600 dark:hover:text-blue-400"
            >
              Report Found
            </Link>
            <Link to="/auth" className="inline-flex min-h-11 items-center hover:text-blue-600 dark:hover:text-blue-400">
              {user ? 'Account' : 'Sign In'}
            </Link>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-start justify-between gap-3 border-t border-slate-100 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center dark:border-slate-800 dark:text-slate-400">
          <p>&copy; {new Date().getFullYear()} FindBack AI. Built for safe community item recovery.</p>
          <p className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            Zero-leakage private clues &amp; safe public handover zones
          </p>
        </div>
      </div>
    </footer>
  );
}

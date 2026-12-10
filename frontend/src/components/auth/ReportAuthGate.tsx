import { useState, type ReactNode } from 'react';
import { Lock, ArrowRight } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { AuthPromptModal } from '@/components/auth/AuthPromptModal';
import { useAuth } from '@/contexts/AuthContext';

interface ReportAuthGateProps {
  children: ReactNode;
  reportLabel: string;
}

export function ReportAuthGate({ children, reportLabel }: ReportAuthGateProps) {
  const { user, loading } = useAuth();
  const [modalOpen, setModalOpen] = useState(true);

  if (loading) {
    return (
      <AppShell>
        <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
          <LoadingSkeleton variant="card" count={2} />
        </div>
      </AppShell>
    );
  }

  if (!user) {
    return (
      <AppShell>
        <div className="mx-auto max-w-xl px-4 py-14 sm:px-6">
          <div className="surface-card rounded-2xl p-6 text-center sm:p-8">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
              <Lock className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
              Authentication Required to {reportLabel}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Sign in to continue. Create an account or log in to submit your report and help reunite lost belongings with their owners.
            </p>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="mt-6 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              Sign in or Create Account
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <AuthPromptModal
            open={modalOpen}
            onClose={() => setModalOpen(false)}
            actionTitle={`Sign in to ${reportLabel}`}
          />
        </div>
      </AppShell>
    );
  }

  return <>{children}</>;
}

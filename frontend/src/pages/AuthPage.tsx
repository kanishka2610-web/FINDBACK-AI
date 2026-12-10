import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Compass, Eye, EyeOff, KeyRound, Mail, ShieldCheck, User } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { authService } from '@/services/authService';

type AuthMode = 'login' | 'signup' | 'forgot' | 'onboarding';

interface AuthPageProps {
  initialMode?: AuthMode;
}

export function AuthPage({ initialMode }: AuthPageProps) {
  useDocumentTitle('Sign In');
  const { user, isDemoMode, loginWithEmail, signupWithEmail, loginWithGoogle, loginDemoRole, updateProfile } =
    useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from ?? '/dashboard';

  const [mode, setMode] = useState<AuthMode>(
    initialMode ?? (user && !user.onboardingCompleted ? 'onboarding' : 'login')
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [safeArea, setSafeArea] = useState(user?.preferredSafeArea ?? 'Civic Center / Main Library');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        await loginWithEmail(email, password);
        showToast('Signed in successfully', 'Welcome back to FindBack AI.', 'success');
        navigate(redirectTo);
      } else if (mode === 'signup') {
        await signupWithEmail(email, password, displayName);
        showToast('Account created', 'Complete your recovery profile preferences.', 'success');
        setMode('onboarding');
      } else if (mode === 'forgot') {
        await authService.sendPasswordReset(email);
        showToast('Reset email sent', `Check ${email} for password reset instructions.`, 'info');
        setMode('login');
      } else if (mode === 'onboarding') {
        await updateProfile({
          displayName: displayName.trim() || 'FindBack Member',
          preferredSafeArea: safeArea.trim(),
          phone: phone.trim(),
          onboardingCompleted: true,
        });
        showToast('Profile ready', 'Your FindBack AI workspace is configured.', 'success');
        navigate(redirectTo);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed. Please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const profile = await loginWithGoogle();
      showToast('Signed in with Google', `Welcome, ${profile.displayName}.`, 'success');
      navigate(profile.onboardingCompleted ? redirectTo : '/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoRole = (role: 'user' | 'admin') => {
    const profile = loginDemoRole(role);
    showToast(
      `Entered Demo Preview (${role === 'admin' ? 'Admin' : 'Member'})`,
      `Signed in locally as ${profile.displayName}.`,
      'info'
    );
    navigate(role === 'admin' ? '/admin' : redirectTo);
  };

  return (
    <AppShell withSidebar={false}>
      <div className="mx-auto flex max-w-lg flex-col justify-center px-4 py-12 sm:px-6">
        <div className="surface-card rounded-2xl p-6 sm:p-8">
          <div className="mb-6 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-violet-600 text-white">
              <Compass className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {mode === 'login' && 'Sign in to FindBack AI'}
              {mode === 'signup' && 'Create your FindBack account'}
              {mode === 'forgot' && 'Reset your password'}
              {mode === 'onboarding' && 'Complete profile setup'}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              {mode === 'onboarding'
                ? 'Set your preferred safe-exchange area and display identity.'
                : 'Track lost/found reports, review AI matches, and verify ownership.'}
            </p>
          </div>

          {mode !== 'onboarding' && (
            <div className="mb-6 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              {(
                [
                  ['login', 'Sign In'],
                  ['signup', 'Sign Up'],
                  ['forgot', 'Reset'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode(key);
                  }}
                  className={`min-h-10 rounded-lg text-xs font-semibold transition-colors ${
                    mode === key
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {(mode === 'signup' || mode === 'onboarding') && (
              <div>
                <label
                  htmlFor="auth-display-name"
                  className="mb-1.5 block text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                  Full Name *
                </label>
                <div className="relative">
                  <User
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-display-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="min-h-11 w-full rounded-xl border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              </div>
            )}

            {mode !== 'onboarding' && (
              <div>
                <label
                  htmlFor="auth-email"
                  className="mb-1.5 block text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                  Email Address *
                </label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="min-h-11 w-full rounded-xl border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              </div>
            )}

            {(mode === 'login' || mode === 'signup') && (
              <div>
                <label
                  htmlFor="auth-password"
                  className="mb-1.5 block text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                  Password *
                </label>
                <div className="relative">
                  <KeyRound
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="min-h-11 w-full rounded-xl border border-slate-200 bg-white pr-11 pl-9 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded-lg p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {mode === 'onboarding' && (
              <>
                <div>
                  <label
                    htmlFor="auth-safe-area"
                    className="mb-1.5 block text-sm font-medium text-slate-800 dark:text-slate-200"
                  >
                    Preferred Safe Meetup Neighborhood
                  </label>
                  <input
                    id="auth-safe-area"
                    type="text"
                    value={safeArea}
                    onChange={(e) => setSafeArea(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="auth-phone"
                    className="mb-1.5 block text-sm font-medium text-slate-800 dark:text-slate-200"
                  >
                    Recovery Contact Phone (kept private until verified)
                  </label>
                  <input
                    id="auth-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+1 (555) 010-9900"
                    className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="min-h-11 w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-60"
            >
              {submitting
                ? 'Please wait...'
                : mode === 'login'
                  ? 'Sign In'
                  : mode === 'signup'
                    ? 'Create Account'
                    : mode === 'forgot'
                      ? 'Send Reset Link'
                      : 'Save Profile & Continue'}
            </button>
          </form>

          {mode !== 'onboarding' && mode !== 'forgot' && (
            <>
              <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                <span>or continue with</span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleGoogleLogin()}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                Continue with Google
              </button>
            </>
          )}

          {isDemoMode && (
            <div className="mt-6 rounded-xl border border-violet-200 bg-violet-50/70 p-4 dark:border-violet-900 dark:bg-violet-950/40">
              <p className="text-xs font-semibold text-violet-900 dark:text-violet-200">
                Instant Demo Preview Access
              </p>
              <p className="mt-1 text-xs text-violet-700 dark:text-violet-300">
                Explore the full dashboard, verification center, or admin console locally without Firebase keys.
              </p>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => handleDemoRole('user')}
                  className="min-h-10 rounded-lg bg-violet-700 px-3 text-xs font-semibold text-white hover:bg-violet-800"
                >
                  Enter as Member
                </button>
                <button
                  type="button"
                  onClick={() => handleDemoRole('admin')}
                  className="min-h-10 rounded-lg border border-violet-300 bg-white px-3 text-xs font-semibold text-violet-800 hover:bg-violet-100 dark:border-violet-700 dark:bg-slate-900 dark:text-violet-200"
                >
                  Enter as Admin
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}

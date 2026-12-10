import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { AppShell } from '@/components/layout/AppShell';
import { AuthPromptProvider } from '@/context/AuthPromptContext';
import { ProtectedRoute } from '@/routes/ProtectedRoute';

const LandingPage = lazy(() =>
  import('@/pages/LandingPage').then((m) => ({ default: m.LandingPage }))
);
const AuthPage = lazy(() =>
  import('@/pages/AuthPage').then((m) => ({ default: m.AuthPage }))
);
const DashboardPage = lazy(() =>
  import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const ReportLostPage = lazy(() =>
  import('@/pages/ReportLostPage').then((m) => ({ default: m.ReportLostPage }))
);
const ReportFoundPage = lazy(() =>
  import('@/pages/ReportFoundPage').then((m) => ({ default: m.ReportFoundPage }))
);
const BrowseItemsPage = lazy(() =>
  import('@/pages/BrowseItemsPage').then((m) => ({ default: m.BrowseItemsPage }))
);
const MatchDetailsPage = lazy(() =>
  import('@/pages/MatchDetailsPage').then((m) => ({ default: m.MatchDetailsPage }))
);
const VerificationCenterPage = lazy(() =>
  import('@/pages/VerificationCenterPage').then((m) => ({ default: m.VerificationCenterPage }))
);
const NotificationsPage = lazy(() =>
  import('@/pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
);
const ProfileSettingsPage = lazy(() =>
  import('@/pages/ProfileSettingsPage').then((m) => ({ default: m.ProfileSettingsPage }))
);
const AdminDashboardPage = lazy(() =>
  import('@/pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);

function PageFallback() {
  return (
    <AppShell withSidebar={false}>
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <LoadingSkeleton variant="card" count={3} />
      </div>
    </AppShell>
  );
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <AuthPromptProvider>
        <Suspense fallback={<PageFallback />}>
          <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/login" element={<AuthPage initialMode="login" />} />
          <Route path="/signup" element={<AuthPage initialMode="signup" />} />
          <Route path="/forgot-password" element={<AuthPage initialMode="forgot" />} />
          <Route path="/browse" element={<BrowseItemsPage />} />
          <Route path="/report/lost" element={<ReportLostPage />} />
          <Route path="/report-lost" element={<Navigate to="/report/lost" replace />} />
          <Route path="/report/found" element={<ReportFoundPage />} />
          <Route path="/report-found" element={<Navigate to="/report/found" replace />} />

          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/matches/:matchId"
            element={
              <ProtectedRoute>
                <MatchDetailsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/verification"
            element={
              <ProtectedRoute>
                <VerificationCenterPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/notifications"
            element={
              <ProtectedRoute>
                <NotificationsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings"
            element={
              <ProtectedRoute>
                <ProfileSettingsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute requiredRole="admin">
                <AdminDashboardPage />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      </AuthPromptProvider>
    </BrowserRouter>
  );
}

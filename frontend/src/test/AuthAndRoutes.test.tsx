import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { ToastProvider } from '@/context/ToastContext';
import { AuthPage } from '@/pages/AuthPage';
import { ProtectedRoute } from '@/routes/ProtectedRoute';

function AuthHarness() {
  const { user, logout } = useAuth();
  return (
    <div>
      <span data-testid="auth-state">{user ? `${user.email}:${user.role}` : 'signed-out'}</span>
      {user && (
        <button type="button" onClick={() => void logout()}>
          Logout Now
        </button>
      )}
    </div>
  );
}

function renderWithRouter(initialEntries: string[]) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <AuthHarness />
            <Routes>
              <Route path="/auth" element={<AuthPage />} />
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <div>Dashboard Protected View</div>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <div>Admin Protected View</div>
                  </ProtectedRoute>
                }
              />
            </Routes>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </MemoryRouter>
  );
}

describe('Firebase Auth flows, logout, and protected/role routes', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('redirects unauthenticated users from protected routes to /auth', async () => {
    renderWithRouter(['/dashboard']);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Sign in to FindBack AI/i })).toBeInTheDocument();
    });
    expect(screen.queryByText('Dashboard Protected View')).not.toBeInTheDocument();
  });

  it('supports registration, onboarding, and logout', async () => {
    renderWithRouter(['/auth']);

    fireEvent.click(screen.getByRole('button', { name: 'Sign Up' }));
    fireEvent.change(screen.getByLabelText(/Full Name/i), {
      target: { value: 'Priya Nair' },
    });
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'priya@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/Password \*/i), {
      target: { value: 'StrongPass123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));

    await waitFor(() => {
      expect(screen.getByTestId('auth-state')).toHaveTextContent('priya@example.com:user');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Logout Now' }));
    await waitFor(() => {
      expect(screen.getByTestId('auth-state')).toHaveTextContent('signed-out');
    });
  });

  it('supports email login and enforces role-based route protection', async () => {
    renderWithRouter(['/auth']);

    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'member@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/Password \*/i), {
      target: { value: 'StrongPass123' },
    });
    const submitBtn = screen
      .getAllByRole('button', { name: 'Sign In' })
      .find((btn) => btn.getAttribute('type') === 'submit');
    expect(submitBtn).toBeDefined();
    fireEvent.click(submitBtn!);

    await waitFor(() => {
      expect(screen.getByText('Dashboard Protected View')).toBeInTheDocument();
    });
    expect(screen.getByTestId('auth-state')).toHaveTextContent('member@example.com:user');
  });

  it('supports Google sign-in and blocks non-admin users from /admin', async () => {
    renderWithRouter(['/auth']);

    fireEvent.click(screen.getByRole('button', { name: /Continue with Google/i }));

    await waitFor(() => {
      expect(screen.getByText('Dashboard Protected View')).toBeInTheDocument();
    });

    // Attempting /admin as standard user redirects back to /dashboard
    cleanup();
    renderWithRouter(['/admin']);
    await waitFor(() => {
      expect(screen.getByText('Dashboard Protected View')).toBeInTheDocument();
    });
    expect(screen.queryByText('Admin Protected View')).not.toBeInTheDocument();
  });

  it('allows admin role to access /admin protected route', async () => {
    renderWithRouter(['/auth']);

    fireEvent.click(screen.getByRole('button', { name: 'Enter as Admin' }));

    await waitFor(() => {
      expect(screen.getByText('Admin Protected View')).toBeInTheDocument();
    });
  });

  it('serves homepage and nested React routes cleanly on direct access or refresh', async () => {
    localStorage.setItem(
      'findback_demo_user',
      JSON.stringify({
        uid: 'u_nav',
        email: 'nav@findback.ai',
        displayName: 'Nav Tester',
        role: 'user',
        status: 'active',
        onboardingCompleted: true,
        trustScore: 95,
        notificationPreferences: {
          pushEnabled: true,
          emailDigest: true,
          matchAlerts: true,
          verificationAlerts: true,
          recoveryAlerts: true,
        },
        privacySettings: {
          fuzzyPublicLocation: true,
          hidePhoneUntilVerified: true,
          showProfileBadges: true,
        },
        createdAt: '2026-12-01T00:00:00Z',
      })
    );

    const routeChecks: Array<[string, RegExp]> = [
      ['/', /Lost something\?/i],
      ['/browse', /Browse Lost & Found Reports/i],
      ['/report-lost', /Report a Lost Item/i],
      ['/report-found', /Report a Found Item/i],
      ['/dashboard', /Welcome back, Nav Tester/i],
      ['/verification', /Ownership Verification Center/i],
    ];

    for (const [path, headingRegex] of routeChecks) {
      cleanup();
      window.history.pushState({}, '', path);
      render(<App />);
      await waitFor(
        () => {
          expect(screen.getByRole('heading', { level: 1, name: headingRegex })).toBeInTheDocument();
        },
        { timeout: 4000 }
      );
    }
    window.history.pushState({}, '', '/');
  });
});

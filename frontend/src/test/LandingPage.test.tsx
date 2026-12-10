import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from '@/context/AuthContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { ToastProvider } from '@/context/ToastContext';
import { LandingPage } from '@/pages/LandingPage';

describe('LandingPage', () => {
  it('renders core headline, CTAs, and transparent telemetry without fake stats', async () => {
    render(
      <MemoryRouter>
        <ThemeProvider>
          <ToastProvider>
            <AuthProvider>
              <LandingPage />
            </AuthProvider>
          </ToastProvider>
        </ThemeProvider>
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { name: /Lost something\? Let's bring it back\./i })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Report Lost Item/i })).toHaveAttribute(
      'href',
      '/report/lost'
    );
    expect(screen.getByRole('link', { name: /Report Found Item/i })).toHaveAttribute(
      'href',
      '/report/found'
    );

    await waitFor(() => {
      expect(screen.getByText('Awaiting Live Backend')).toBeInTheDocument();
    });
    expect(screen.getByText('Demo Preview Content')).toBeInTheDocument();
  });
});

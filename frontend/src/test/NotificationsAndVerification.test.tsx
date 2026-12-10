import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthProvider } from '@/contexts/AuthContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { ToastProvider } from '@/context/ToastContext';
import { NotificationsPage } from '@/pages/NotificationsPage';
import { VerificationCenterPage } from '@/pages/VerificationCenterPage';

function wrap(ui: React.ReactNode) {
  return render(
    <MemoryRouter>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>{ui}</AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </MemoryRouter>
  );
}

describe('Notifications Center and Verification Center UI', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('displays in-app notification history even when push notifications are unavailable', async () => {
    wrap(<NotificationsPage />);

    await waitFor(() => {
      expect(screen.getByText(/91% AI Match Found/i)).toBeInTheDocument();
    });
    expect(
      screen.getByText(/in-app Notification Center/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Mark All Read/i }));
    await waitFor(() => {
      expect(screen.getByText('All notifications marked read')).toBeInTheDocument();
    });
  });

  it('allows submitting verification answers and unlocking handover plan', async () => {
    wrap(<VerificationCenterPage />);

    await waitFor(() => {
      expect(screen.getByText(/Private Ownership Questions/i)).toBeInTheDocument();
    });

    const inputs = screen.getAllByPlaceholderText(/Provide your private answer/i);
    for (const input of inputs) {
      fireEvent.change(input, { target: { value: 'Verified private detail' } });
    }

    fireEvent.click(screen.getByRole('button', { name: /Submit Verification Responses/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Approve Ownership/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Approve Ownership/i }));

    await waitFor(() => {
      expect(screen.getByText(/Safe Handover & Recovery Plan/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Save Handover Schedule/i }));
    await waitFor(() => {
      expect(screen.getByText('Handover scheduled')).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByLabelText(/I consent to share recovery coordination details/i)
    );
    await waitFor(() => {
      expect(screen.getByText('Contact consent enabled')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Dispute reason/i), {
      target: { value: 'Counterpart did not arrive at meetup' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Dispute/i }));
    await waitFor(() => {
      expect(screen.getByText('Dispute logged')).toBeInTheDocument();
    });
  });
});

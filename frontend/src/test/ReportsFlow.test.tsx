import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { AuthPromptProvider } from '@/context/AuthPromptContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { ToastProvider } from '@/context/ToastContext';
import { LandingPage } from '@/pages/LandingPage';
import { ReportLostPage } from '@/pages/ReportLostPage';
import { ReportFoundPage } from '@/pages/ReportFoundPage';
import { BrowseItemsPage } from '@/pages/BrowseItemsPage';
import { ITEM_CATEGORIES } from '@/config/constants';

function SignedInFixture({ children }: { children: React.ReactNode }) {
  const { user, loginDemoRole } = useAuth();
  if (!user) {
    return (
      <button type="button" onClick={() => loginDemoRole('user')}>
        Authenticate Fixture User
      </button>
    );
  }
  return <>{children}</>;
}

function wrap(ui: React.ReactNode, initialEntries: string[] = ['/']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <AuthPromptProvider>{ui}</AuthPromptProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </MemoryRouter>
  );
}

describe('Public Browsing, Auth-Gated Reporting & Lost/Found Flows', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('prevents unauthenticated guests from submitting reports and shows sign-in prompt', async () => {
    wrap(<ReportLostPage />);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(
      screen.getAllByText(/Sign in to continue\. Create an account or log in to submit your report/i)
        .length
    ).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole('button', { name: /Submit Lost Report/i })).not.toBeInTheDocument();
  });

  it('opens Auth dialog when guest clicks Report Lost Item on LandingPage and redirects after auth', async () => {
    wrap(
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/report/lost" element={<ReportLostPage />} />
      </Routes>,
      ['/']
    );

    fireEvent.click(screen.getByRole('link', { name: /Report Lost Item/i }));

    expect(
      await screen.findByText(/Sign in to continue\. Create an account or log in to submit your report/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Demo Preview: Sign in as Alex Rivera/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Report a Lost Item/i })).toBeInTheDocument();
    });
  });

  it('allows authenticated user to render all 10 categories and submit a Lost report', async () => {
    wrap(
      <SignedInFixture>
        <ReportLostPage />
      </SignedInFixture>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Authenticate Fixture User' }));

    const select = (await screen.findByLabelText(/Category \*/i)) as HTMLSelectElement;
    expect(select.options).toHaveLength(10);
    for (const cat of ITEM_CATEGORIES) {
      expect(screen.getByRole('option', { name: cat.label })).toBeInTheDocument();
    }

    fireEvent.change(screen.getByLabelText(/Item Name \*/i), {
      target: { value: 'Blue Samsung Galaxy S24' },
    });
    fireEvent.change(select, { target: { value: 'mobile_phones' } });
    fireEvent.change(screen.getByLabelText(/Public Description \*/i), {
      target: { value: 'Left on bench near library south entrance in matte black case.' },
    });
    fireEvent.change(screen.getByLabelText(/Private clue answer 1/i), {
      target: { value: 'Golden retriever lockscreen wallpaper' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Submit Lost Report/i }));

    await waitFor(() => {
      expect(screen.getByText('Lost report submitted')).toBeInTheDocument();
    });
  });

  it('allows authenticated user to submit a Found report with public & private details', async () => {
    wrap(
      <SignedInFixture>
        <ReportFoundPage />
      </SignedInFixture>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Authenticate Fixture User' }));

    fireEvent.change(await screen.findByLabelText(/Item Name \*/i), {
      target: { value: 'Gold Hoop Earrings Pouch' },
    });
    fireEvent.change(screen.getByLabelText(/Category \*/i), {
      target: { value: 'jewellery' },
    });
    fireEvent.change(screen.getByLabelText(/Item Description \*/i), {
      target: { value: 'Small velvet pouch found on cafe patio table near corner seat.' },
    });
    fireEvent.change(screen.getByLabelText(/Private detail value 1/i), {
      target: { value: 'Initials M.C. stamped inside velvet flap' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Submit Found Report/i }));

    await waitFor(() => {
      expect(screen.getByText('Found item logged')).toBeInTheDocument();
    });
  });

  it('allows guests to browse Lost/Found reports, search/filter, and inspect public item details', async () => {
    wrap(<BrowseItemsPage />);

    await waitFor(() => {
      expect(screen.getByText(/Showing .* of .* reports/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Previous/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Next/i })).toBeInTheDocument();

    const inspectButtons = screen.getAllByRole('button', { name: /Inspect Public Details/i });
    expect(inspectButtons.length).toBeGreaterThan(0);
    fireEvent.click(inspectButtons[0]);

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Approximate Public Area/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Close item details/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('validates image file type and 5MB size limit independently of Firebase Storage', async () => {
    const { validateImageFile, storageService } = await import('@/services/storageService');
    const badFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    expect(() => validateImageFile(badFile)).toThrow(/Unsupported file/i);

    const bigFile = new File([new Uint8Array(6 * 1024 * 1024)], 'huge.png', {
      type: 'image/png',
    });
    expect(() => validateImageFile(bigFile)).toThrow(/exceeds the 5 MB upload limit/i);

    const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'item.png', {
      type: 'image/png',
    });
    const uploaded = await storageService.uploadItemImage(pngFile, 'uid_test', 'lost');
    expect(uploaded.storageBackend).toBe('inline');
    expect(uploaded.url.startsWith('data:image/png')).toBe(true);
  });
});

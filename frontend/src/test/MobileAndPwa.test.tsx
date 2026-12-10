import fs from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/contexts/AuthContext';
import { AuthPromptProvider } from '@/context/AuthPromptContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { ToastProvider } from '@/context/ToastContext';
import { LandingPage } from '@/pages/LandingPage';
import { BrowseItemsPage } from '@/pages/BrowseItemsPage';
import { ReportLostPage } from '@/pages/ReportLostPage';
import { CameraCaptureModal } from '@/components/items/CameraCaptureModal';

function renderApp(ui: React.ReactNode, initialEntries: string[] = ['/']) {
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

describe('Mobile Navigation, Filter Drawer, Camera Compression & PWA', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('renders mobile bottom navigation and gates guest Lost clicks with auth prompt', async () => {
    renderApp(
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/report/lost" element={<ReportLostPage />} />
      </Routes>
    );

    const mobileNav = screen.getByRole('navigation', { name: /Mobile bottom navigation/i });
    expect(mobileNav).toBeInTheDocument();
    expect(mobileNav).toHaveTextContent('Home');
    expect(mobileNav).toHaveTextContent('Browse');
    expect(mobileNav).toHaveTextContent('Lost');
    expect(mobileNav).toHaveTextContent('Found');
    expect(mobileNav).toHaveTextContent('Sign In');

    const lostBottomLink = screen
      .getAllByRole('link', { name: /^Lost$/i })
      .find((el) => mobileNav.contains(el));
    expect(lostBottomLink).toBeDefined();
    fireEvent.click(lostBottomLink!);

    expect(
      await screen.findByText(/Sign in to continue\. Create an account or log in to submit your report/i)
    ).toBeInTheDocument();
  });

  it('toggles mobile slide-up filter drawer on BrowseItemsPage without login', async () => {
    renderApp(<BrowseItemsPage />, ['/browse']);

    await waitFor(() => {
      expect(screen.getByText(/Showing .* of .* reports/i)).toBeInTheDocument();
    });

    const filterTrigger = screen.getByRole('button', { name: /Open filters/i });
    fireEvent.click(filterTrigger);
    expect(filterTrigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: /^Done$/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Done$/i }));
    expect(filterTrigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('downscales high-resolution camera frames to <=1600px JPEG before upload', async () => {
    const stopTrack = vi.fn();
    const mockStream = {
      getTracks: () => [{ stop: stopTrack }],
    } as unknown as MediaStream;

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockResolvedValue(mockStream) },
    });
    Object.defineProperty(URL, 'createObjectURL', {
      writable: true,
      value: vi.fn(() => 'blob:compressed-camera'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', { writable: true, value: vi.fn() });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();

    // Simulate 3840x2160 4K camera video feed
    Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', {
      configurable: true,
      get: () => 3840,
    });
    Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', {
      configurable: true,
      get: () => 2160,
    });

    let capturedCanvasWidth = 0;
    let capturedCanvasHeight = 0;
    let capturedQuality: number | undefined;
    const drawImage = vi.fn(function (this: unknown, _v: unknown, _x: number, _y: number, w: number, h: number) {
      capturedCanvasWidth = w;
      capturedCanvasHeight = h;
    });

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb, mime, quality) => {
      capturedQuality = quality;
      cb(new Blob([new Uint8Array([255, 216, 255])], { type: mime ?? 'image/jpeg' }));
    });

    const onCapture = vi.fn();
    render(
      <CameraCaptureModal
        open
        onClose={vi.fn()}
        onCapture={onCapture}
      />
    );

    await waitFor(() => expect(screen.getByLabelText('Live camera preview')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /^Capture$/i }));

    expect(capturedCanvasWidth).toBe(1600);
    expect(capturedCanvasHeight).toBe(900);
    expect(capturedQuality).toBe(0.82);

    fireEvent.click(await screen.findByRole('button', { name: /Use Photo/i }));
    expect(onCapture).toHaveBeenCalledTimes(1);
    expect(stopTrack).toHaveBeenCalled();
  });

  it('ships valid PWA manifest and safe static-only service worker excluding APIs', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    const manifestRaw = fs.readFileSync(path.join(publicDir, 'manifest.webmanifest'), 'utf-8');
    const manifest = JSON.parse(manifestRaw) as {
      name: string;
      short_name: string;
      display: string;
      theme_color: string;
      icons: Array<{ src: string; sizes: string }>;
    };

    expect(manifest.name).toBe('FindBack AI');
    expect(manifest.short_name).toBe('FindBack');
    expect(manifest.display).toBe('standalone');
    expect(manifest.theme_color).toBe('#2563EB');
    expect(manifest.icons.some((i) => i.sizes === '192x192')).toBe(true);
    expect(manifest.icons.some((i) => i.sizes === '512x512')).toBe(true);
    expect(fs.existsSync(path.join(publicDir, 'icons', 'icon-192.png'))).toBe(true);
    expect(fs.existsSync(path.join(publicDir, 'icons', 'icon-512.png'))).toBe(true);

    const swSource = fs.readFileSync(path.join(publicDir, 'sw.js'), 'utf-8');
    expect(swSource).toContain("url.pathname.startsWith('/api/')");
    expect(swSource).toContain("request.headers.has('Authorization')");
  });

  it('surfaces error feedback on NotificationsPage instead of hiding live failures', async () => {
    const { NotificationsPage } = await import('@/pages/NotificationsPage');
    const { notificationsService } = await import('@/services/notificationsService');
    vi.spyOn(notificationsService, 'listNotifications').mockRejectedValueOnce(
      new Error('Live backend unreachable')
    );

    renderApp(<NotificationsPage />);

    expect(await screen.findByText(/Unable to load notifications/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: /Notifications/i })).toBeInTheDocument();
  });

  it('renders accessible headings and controls across secondary pages (Dashboard, MatchDetails, ProfileSettings, Admin)', async () => {
    const { ProfileSettingsPage } = await import('@/pages/ProfileSettingsPage');
    const { MatchDetailsPage } = await import('@/pages/MatchDetailsPage');
    const { AdminDashboardPage } = await import('@/pages/AdminDashboardPage');

    const { unmount } = renderApp(<ProfileSettingsPage />);
    expect(screen.getByRole('heading', { level: 1, name: /Profile & Settings/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Display Name/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save Changes/i })).toBeInTheDocument();
    unmount();

    const { unmount: unmountMatch } = renderApp(<MatchDetailsPage />);
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    unmountMatch();

    renderApp(<AdminDashboardPage />);
    expect(screen.getByRole('heading', { level: 1, name: /Admin & Trust Console/i })).toBeInTheDocument();
    expect(screen.getByRole('tablist', { name: /Admin sections/i })).toBeInTheDocument();
  });
});

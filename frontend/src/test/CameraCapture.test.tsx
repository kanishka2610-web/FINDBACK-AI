import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/contexts/AuthContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { ToastProvider } from '@/context/ToastContext';
import { ImageUploader } from '@/components/items/ImageUploader';

function renderUploader(onChange = vi.fn()) {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <ImageUploader images={[]} onChange={onChange} reportType="lost" />
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

describe('CameraCaptureModal & ImageUploader', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(URL, 'createObjectURL', {
      writable: true,
      value: vi.fn(() => 'blob:mock-camera-preview'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      writable: true,
      value: vi.fn(),
    });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  });

  it('does not request camera access on initial load and starts rear camera on Take Photo click', async () => {
    const stopTrack = vi.fn();
    const mockStream = {
      getTracks: () => [{ stop: stopTrack }],
    } as unknown as MediaStream;

    const getUserMedia = vi.fn().mockResolvedValue(mockStream);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });

    renderUploader();

    expect(getUserMedia).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Take Photo/i }));

    await waitFor(() => {
      expect(getUserMedia).toHaveBeenCalledWith(
        expect.objectContaining({
          video: expect.objectContaining({ facingMode: { ideal: 'environment' } }),
        })
      );
    });
    expect(screen.getByLabelText('Live camera preview')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Close camera modal/i }));
    expect(stopTrack).toHaveBeenCalled();
  });

  it('captures photo via canvas, supports Retake, and submits photo on Use Photo', async () => {
    const stopTrack = vi.fn();
    const mockStream = {
      getTracks: () => [{ stop: stopTrack }],
    } as unknown as MediaStream;

    const getUserMedia = vi.fn().mockResolvedValue(mockStream);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });

    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(new Blob([new Uint8Array([255, 216, 255])], { type: 'image/jpeg' }));
    });

    const onChange = vi.fn();
    renderUploader(onChange);

    fireEvent.click(screen.getByRole('button', { name: /Take Photo/i }));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: /^Capture$/i }));
    expect(drawImage).toHaveBeenCalled();
    expect(await screen.findByAltText('Captured item preview')).toBeInTheDocument();

    // Retake re-opens camera stream
    fireEvent.click(screen.getByRole('button', { name: /Retake/i }));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));

    // Capture again and click Use Photo
    fireEvent.click(screen.getByRole('button', { name: /^Capture$/i }));
    expect(await screen.findByAltText('Captured item preview')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Use Photo/i }));

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(expect.arrayContaining([expect.any(String)]));
    });
    expect(stopTrack).toHaveBeenCalled();
  });

  it('handles camera permission denial gracefully with gallery fallback', async () => {
    const deniedErr = Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' });
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockRejectedValue(deniedErr) },
    });

    const onChange = vi.fn();
    renderUploader(onChange);

    fireEvent.click(screen.getByRole('button', { name: /Take Photo/i }));

    expect(await screen.findByText(/Camera permission was denied/i)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Choose from Gallery/i }).length).toBeGreaterThanOrEqual(1);

    // Gallery selection still works independently
    const fileInput = screen.getByLabelText(/Choose photos from gallery/i) as HTMLInputElement;
    const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'gallery.png', {
      type: 'image/png',
    });
    fireEvent.change(fileInput, { target: { files: [pngFile] } });

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(expect.arrayContaining([expect.any(String)]));
    });
  });
});

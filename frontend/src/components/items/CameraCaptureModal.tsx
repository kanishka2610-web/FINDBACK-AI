import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ImagePlus,
  RefreshCw,
  RotateCcw,
  VideoOff,
  X,
} from 'lucide-react';

interface CameraCaptureModalProps {
  open: boolean;
  onClose: () => void;
  onCapture: (file: File) => void;
  onFallbackGallery?: () => void;
}

type FacingMode = 'environment' | 'user';

function stopMediaStream(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

export function CameraCaptureModal({
  open,
  onClose,
  onCapture,
  onFallbackGallery,
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facingMode, setFacingMode] = useState<FacingMode>('environment');
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [capturedPreviewUrl, setCapturedPreviewUrl] = useState<string | null>(null);

  const releaseStream = useCallback(() => {
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const releasePreviewUrl = useCallback((url: string | null) => {
    if (url && url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
    }
  }, []);

  const handleClose = useCallback(() => {
    releaseStream();
    setCapturedFile(null);
    setCapturedPreviewUrl((prev) => {
      releasePreviewUrl(prev);
      return null;
    });
    setError(null);
    onClose();
  }, [onClose, releasePreviewUrl, releaseStream]);

  useEffect(() => {
    if (!open) {
      releaseStream();
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, handleClose, releaseStream]);

  useEffect(() => {
    if (!open || capturedPreviewUrl !== null) {
      releaseStream();
      return;
    }

    let cancelled = false;

    async function startCamera() {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setError('Camera capture is not supported in this browser. Choose a photo from your gallery instead.');
        return;
      }

      setStarting(true);
      setError(null);
      releaseStream();

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        });

        if (cancelled) {
          stopMediaStream(stream);
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        if (cancelled) return;
        const domName = (err as { name?: string } | null)?.name ?? '';
        if (domName === 'NotAllowedError' || domName === 'PermissionDeniedError') {
          setError(
            'Camera permission was denied. Allow camera access in your browser settings or choose an image from your gallery.'
          );
        } else if (domName === 'NotFoundError' || domName === 'DevicesNotFoundError') {
          setError('No camera was found on this device. Please choose an image from your gallery.');
        } else {
          setError(
            'Unable to start the camera. On mobile or remote hosts ensure HTTPS is used, or upload from your gallery.'
          );
        }
      } finally {
        if (!cancelled) setStarting(false);
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      releaseStream();
    };
  }, [open, facingMode, capturedPreviewUrl, releaseStream]);

  useEffect(() => {
    return () => {
      releaseStream();
    };
  }, [releaseStream]);

  if (!open) return null;

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    const rawWidth = video.videoWidth || 1280;
    const rawHeight = video.videoHeight || 720;
    const maxDimension = 1600;
    const scale = Math.min(1, maxDimension / Math.max(rawWidth, rawHeight));
    const width = Math.max(1, Math.round(rawWidth * scale));
    const height = Math.max(1, Math.round(rawHeight * scale));
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setError('Could not initialize image capture context.');
      return;
    }

    ctx.drawImage(video, 0, 0, width, height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError('Failed to capture photo. Please try again.');
          return;
        }
        const file = new File([blob], `findback_camera_${Date.now()}.jpg`, {
          type: 'image/jpeg',
        });
        const previewUrl = URL.createObjectURL(blob);
        releaseStream();
        setCapturedFile(file);
        setCapturedPreviewUrl((prev) => {
          releasePreviewUrl(prev);
          return previewUrl;
        });
      },
      'image/jpeg',
      0.82
    );
  };

  const handleRetake = () => {
    setCapturedFile(null);
    setCapturedPreviewUrl((prev) => {
      releasePreviewUrl(prev);
      return null;
    });
  };

  const handleUsePhoto = () => {
    if (!capturedFile) return;
    const fileToSend = capturedFile;
    handleClose();
    onCapture(fileToSend);
  };

  const handleSwitchCamera = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/80 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="surface-card flex max-h-[95dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <h2 id="camera-modal-title" className="text-sm font-semibold text-slate-900 dark:text-white">
              {capturedPreviewUrl ? 'Review Captured Photo' : 'Take Item Photo'}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close camera modal"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="relative flex aspect-[3/4] max-h-[62dvh] w-full items-center justify-center bg-slate-950 sm:aspect-[4/3]">
          {error ? (
            <div className="flex max-w-sm flex-col items-center px-6 text-center text-white">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/20 text-red-300">
                <VideoOff className="h-6 w-6" aria-hidden="true" />
              </div>
              <p className="text-sm leading-relaxed text-slate-200">{error}</p>
              {onFallbackGallery && (
                <button
                  type="button"
                  onClick={() => {
                    handleClose();
                    onFallbackGallery();
                  }}
                  className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <ImagePlus className="h-4 w-4" aria-hidden="true" />
                  Choose from Gallery
                </button>
              )}
            </div>
          ) : capturedPreviewUrl ? (
            <img
              src={capturedPreviewUrl}
              alt="Captured item preview"
              className="h-full w-full object-contain"
            />
          ) : (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                aria-label="Live camera preview"
                className="h-full w-full object-cover"
              />
              {starting && (
                <div className="absolute inset-0 flex items-center justify-center bg-slate-950/50 text-xs font-medium text-white">
                  Starting camera...
                </div>
              )}
            </>
          )}
          <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
        </div>

        <div className="safe-bottom flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200 bg-white px-4 py-3.5 sm:px-5 sm:py-4 dark:border-slate-800 dark:bg-slate-950">
          {capturedPreviewUrl ? (
            <>
              <button
                type="button"
                onClick={handleRetake}
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 sm:flex-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Retake
              </button>
              <button
                type="button"
                onClick={handleUsePhoto}
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 sm:flex-none"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                Use Photo
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleSwitchCamera}
                disabled={Boolean(error) || starting}
                className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>{facingMode === 'environment' ? 'Rear Camera' : 'Front Camera'}</span>
              </button>
              <div className="flex flex-1 items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="min-h-12 rounded-xl px-3.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleCaptureFrame}
                  disabled={Boolean(error) || starting}
                  className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50 sm:flex-none"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  Capture
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

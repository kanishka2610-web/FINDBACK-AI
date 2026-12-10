import { useRef, useState } from 'react';
import { Camera, ImagePlus, Trash2, AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { CameraCaptureModal } from '@/components/items/CameraCaptureModal';
import { useAuth } from '@/contexts/AuthContext';
import { storageService } from '@/services/storageService';

interface ImageUploaderProps {
  images: string[];
  onChange: (nextImages: string[]) => void;
  reportType?: 'lost' | 'found';
  maxImages?: number;
  label?: string;
  helperText?: string;
}

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function ImageUploader({
  images,
  onChange,
  reportType = 'lost',
  maxImages = 4,
  label = 'Upload Item Photos',
  helperText = 'JPEG, PNG, or WebP up to 5 MB each.',
}: ImageUploaderProps) {
  const { user } = useAuth();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const [replaceIndex, setReplaceIndex] = useState<number | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number } | null>(
    null
  );

  const uploadSingleFile = async (file: File): Promise<string | null> => {
    try {
      const result = await storageService.uploadItemImage(
        file,
        user?.uid ?? 'anonymous',
        reportType
      );
      return result.url || null;
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to upload "${file.name}".`);
      return null;
    }
  };

  const handleFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList) return;
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setError(null);
    const remaining = maxImages - images.length;
    if (remaining <= 0) {
      setError(`Maximum of ${maxImages} images reached.`);
      return;
    }

    const selected = files.slice(0, remaining);
    const nextUrls: string[] = [];

    try {
      for (let i = 0; i < selected.length; i += 1) {
        setUploadProgress({ current: i + 1, total: selected.length });
        const url = await uploadSingleFile(selected[i]);
        if (url) nextUrls.push(url);
      }

      if (nextUrls.length > 0) {
        onChange([...images, ...nextUrls]);
      }
    } finally {
      setUploadProgress(null);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleReplaceFile = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || replaceIndex === null) return;
    const targetIdx = replaceIndex;
    setReplaceIndex(null);
    setError(null);
    setUploadProgress({ current: 1, total: 1 });
    try {
      const url = await uploadSingleFile(fileList[0]);
      if (url) {
        onChange(images.map((existing, idx) => (idx === targetIdx ? url : existing)));
      }
    } finally {
      setUploadProgress(null);
      if (replaceInputRef.current) replaceInputRef.current.value = '';
    }
  };

  const removeImage = (index: number) => {
    onChange(images.filter((_, idx) => idx !== index));
  };

  const uploading = uploadProgress !== null;
  const atLimit = images.length >= maxImages;

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <label className="block text-sm font-semibold text-slate-900 dark:text-slate-100">
          {label}
        </label>
        <span className="font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
          {images.length}/{maxImages}
        </span>
      </div>

      {/* Primary Capture & Gallery Controls */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          disabled={uploading || atLimit}
          onClick={() => {
            setError(null);
            setCameraOpen(true);
          }}
          className="flex min-h-12 items-center justify-center gap-2.5 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-50"
        >
          <Camera className="h-4 w-4" aria-hidden="true" />
          <span>Take Photo</span>
        </button>

        <button
          type="button"
          disabled={uploading || atLimit}
          onClick={() => {
            setError(null);
            inputRef.current?.click();
          }}
          className="flex min-h-12 items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 shadow-xs transition-colors hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          <ImagePlus className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <span>Choose from Gallery</span>
        </button>
      </div>

      {/* Drag & Drop Dropzone */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void handleFiles(e.dataTransfer.files);
        }}
        className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-6 py-5 text-center transition-colors hover:border-blue-500 hover:bg-blue-50/40 dark:border-slate-700 dark:bg-slate-900/60 dark:hover:border-blue-400 dark:hover:bg-slate-800/60"
      >
        {uploading ? (
          <div className="flex w-full max-w-xs flex-col items-center gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-700 dark:text-blue-300">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>
                Uploading photo {uploadProgress.current} of {uploadProgress.total}...
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-blue-600 transition-all duration-300"
                style={{
                  width: `${Math.round((uploadProgress.current / uploadProgress.total) * 100)}%`,
                }}
              />
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Or drag and drop photos here &bull; {helperText}
          </p>
        )}

        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_TYPES.join(',')}
          multiple
          aria-label="Choose photos from gallery"
          className="sr-only"
          onChange={(e) => void handleFiles(e.target.files)}
        />
        <input
          ref={replaceInputRef}
          type="file"
          accept={ACCEPTED_TYPES.join(',')}
          aria-label="Replace selected photo"
          className="sr-only"
          onChange={(e) => void handleReplaceFile(e.target.files)}
        />
      </div>

      {error && (
        <p role="alert" className="flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}

      {images.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {images.map((src, idx) => (
            <div
              key={`${src.slice(0, 32)}-${idx}`}
              className="group relative aspect-square overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800"
            >
              <img
                src={src}
                alt={`Uploaded item preview ${idx + 1}`}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
              />
              <div className="absolute top-2 right-2 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setReplaceIndex(idx);
                    replaceInputRef.current?.click();
                  }}
                  aria-label={`Replace photo ${idx + 1}`}
                  title="Replace photo"
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-950/75 text-white opacity-90 transition-opacity hover:bg-blue-600 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => removeImage(idx)}
                  aria-label={`Remove photo ${idx + 1}`}
                  title="Remove photo"
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-950/75 text-white opacity-90 transition-opacity hover:bg-red-600 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => void handleFiles([file])}
        onFallbackGallery={() => inputRef.current?.click()}
      />
    </div>
  );
}

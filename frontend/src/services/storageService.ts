import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { env } from '@/config/env';
import { firebaseStorage } from '@/lib/firebase';
import { apiRequest } from './apiClient';

const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export interface UploadResult {
  url: string;
  storagePath: string | null;
  storageBackend: 'local' | 'firebase' | 'inline';
}

interface BackendUploadResponse {
  id: string;
  filename: string;
  content_type: string;
  size_bytes: number;
  url: string;
  storage_backend: 'local' | 'firebase';
}

export function validateImageFile(file: File): void {
  if (!ALLOWED_MIME_TYPES.includes(file.type)) {
    throw new Error(`Unsupported file "${file.name}". Allowed: JPEG, PNG, WebP.`);
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error(`"${file.name}" exceeds the 5 MB upload limit.`);
  }
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error(`Failed to read "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export const storageService = {
  async uploadItemImage(
    file: File,
    uid: string,
    reportType: 'lost' | 'found'
  ): Promise<UploadResult> {
    validateImageFile(file);

    if (env.firebase.enableFirebaseStorage && firebaseStorage) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const storagePath = `items/${uid}/${reportType}/${Date.now()}_${safeName}`;
      const storageRef = ref(firebaseStorage, storagePath);
      await uploadBytes(storageRef, file, {
        contentType: file.type,
        customMetadata: { uploadedBy: uid },
      });
      const url = await getDownloadURL(storageRef);
      return { url, storagePath, storageBackend: 'firebase' };
    }

    if (env.useLiveBackend) {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('report_type', reportType);
      const uploaded = await apiRequest<BackendUploadResponse>('/uploads/images', {
        method: 'POST',
        body: formData,
      });
      return {
        url: uploaded.url,
        storagePath: uploaded.filename,
        storageBackend: uploaded.storage_backend,
      };
    }

    const dataUrl = await readAsDataUrl(file);
    return { url: dataUrl, storagePath: null, storageBackend: 'inline' };
  },
};

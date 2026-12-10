const rawApiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1';
const derivedOrigin = rawApiBase.replace(/\/api\/v1\/?$/, '');

export const env = {
  apiBaseUrl: rawApiBase,
  apiOrigin: import.meta.env.VITE_API_ORIGIN || derivedOrigin,
  useLiveBackend: import.meta.env.VITE_USE_LIVE_BACKEND === 'true',
  firebase: {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
    appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || '',
    vapidKey: import.meta.env.VITE_FIREBASE_VAPID_KEY || '',
    enableFirebaseStorage: import.meta.env.VITE_ENABLE_FIREBASE_STORAGE === 'true',
  },
};

export const isFirebaseConfigured = Boolean(
  env.firebase.apiKey && env.firebase.authDomain && env.firebase.projectId
);

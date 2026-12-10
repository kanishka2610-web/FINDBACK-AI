const isProdBuild = import.meta.env.PROD;
const isTestEnv = import.meta.env.MODE === 'test';
const rawApiBase =
  import.meta.env.VITE_API_BASE_URL ||
  (isProdBuild ? '/api/v1' : 'http://localhost:8000/api/v1');
const derivedOrigin = rawApiBase.replace(/\/api\/v1\/?$/, '');
const resolvedOrigin =
  import.meta.env.VITE_API_ORIGIN !== undefined && import.meta.env.VITE_API_ORIGIN !== ''
    ? import.meta.env.VITE_API_ORIGIN
    : derivedOrigin;

const firebaseKeysPresent = Boolean(
  import.meta.env.VITE_FIREBASE_API_KEY &&
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN &&
    import.meta.env.VITE_FIREBASE_PROJECT_ID
);
const useLiveBackend =
  import.meta.env.VITE_USE_LIVE_BACKEND === 'true' ||
  (!isTestEnv &&
    isProdBuild &&
    firebaseKeysPresent &&
    import.meta.env.VITE_USE_LIVE_BACKEND !== 'false');

export const env = {
  apiBaseUrl: rawApiBase,
  apiOrigin: resolvedOrigin,
  useLiveBackend,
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

export const isFirebaseConfigured = firebaseKeysPresent;

import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAnalytics, isSupported as isAnalyticsSupported, type Analytics } from 'firebase/analytics';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  type Auth,
} from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import {
  getMessaging,
  getToken,
  isSupported as isMessagingSupported,
  onMessage,
  type Messaging,
} from 'firebase/messaging';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import { env, isFirebaseConfigured } from '@/config/env';

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let firestoreInstance: Firestore | null = null;
let storageInstance: FirebaseStorage | null = null;
let analyticsInstance: Analytics | null = null;

if (isFirebaseConfigured) {
  appInstance =
    getApps().length > 0
      ? getApps()[0]
      : initializeApp({
          apiKey: env.firebase.apiKey,
          authDomain: env.firebase.authDomain,
          projectId: env.firebase.projectId,
          storageBucket: env.firebase.storageBucket,
          messagingSenderId: env.firebase.messagingSenderId,
          appId: env.firebase.appId,
          measurementId: env.firebase.measurementId || undefined,
        });

  authInstance = getAuth(appInstance);
  void setPersistence(authInstance, browserLocalPersistence).catch(() => {
    // Fallback to default persistence in restricted browser environments
  });
  firestoreInstance = getFirestore(appInstance);
  if (env.firebase.enableFirebaseStorage && env.firebase.storageBucket) {
    storageInstance = getStorage(appInstance);
  }
  if (typeof window !== 'undefined' && env.firebase.measurementId) {
    void isAnalyticsSupported()
      .then((supported) => {
        if (supported && appInstance) {
          analyticsInstance = getAnalytics(appInstance);
        }
      })
      .catch(() => {});
  }
}

export const firebaseApp = appInstance;
export const firebaseAuth = authInstance;
export const firestoreDb = firestoreInstance;
export const firebaseStorage = storageInstance;
export const firebaseAnalytics = analyticsInstance;
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export { isFirebaseConfigured };

export async function getFirebaseMessaging(): Promise<Messaging | null> {
  if (!appInstance || typeof window === 'undefined') return null;
  const supported = await isMessagingSupported().catch(() => false);
  if (!supported) return null;
  return getMessaging(appInstance);
}

export async function requestFcmDeviceToken(): Promise<string | null> {
  if (!env.firebase.vapidKey || typeof Notification === 'undefined') return null;
  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();
  if (permission !== 'granted') return null;

  const messaging = await getFirebaseMessaging();
  if (!messaging) return null;

  const registration =
    'serviceWorker' in navigator
      ? await navigator.serviceWorker.register('/firebase-messaging-sw.js').catch(() => undefined)
      : undefined;

  const token = await getToken(messaging, {
    vapidKey: env.firebase.vapidKey,
    serviceWorkerRegistration: registration,
  });
  return token || null;
}

export async function subscribeForegroundMessages(
  handler: (payload: { title?: string; body?: string }) => void
): Promise<() => void> {
  const messaging = await getFirebaseMessaging();
  if (!messaging) return () => {};
  return onMessage(messaging, (msg) => {
    handler({
      title: msg.notification?.title,
      body: msg.notification?.body,
    });
  });
}

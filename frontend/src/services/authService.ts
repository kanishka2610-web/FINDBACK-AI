import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { firebaseAuth, googleAuthProvider, isFirebaseConfigured } from '@/lib/firebase';
import { DEMO_ADMIN_USER, DEMO_USER } from '@/data/demoPreviewData';
import type { UserProfile, UserRole } from '@/types/user';
import { apiRequest } from './apiClient';

const DEMO_SESSION_KEY = 'findback_demo_user';

interface BackendUserDocument {
  uid: string;
  full_name: string;
  email: string;
  photo_url?: string;
  role: UserRole;
  status: 'active' | 'suspended';
  phone?: string;
  preferred_safe_area?: string;
  onboarding_completed?: boolean;
  trust_score?: number;
  created_at: string;
  notification_preferences?: {
    push_enabled: boolean;
    email_digest: boolean;
    match_alerts: boolean;
    verification_alerts: boolean;
    recovery_alerts: boolean;
  };
  privacy_settings?: {
    fuzzy_public_location: boolean;
    hide_phone_until_verified: boolean;
    show_profile_badges: boolean;
  };
}

function mapBackendUser(doc: BackendUserDocument): UserProfile {
  return {
    uid: doc.uid,
    email: doc.email,
    displayName: doc.full_name || doc.email.split('@')[0] || 'FindBack Member',
    phone: doc.phone ?? '',
    avatarUrl: doc.photo_url ?? '',
    preferredSafeArea: doc.preferred_safe_area ?? '',
    role: doc.role === 'admin' ? 'admin' : 'user',
    status: doc.status === 'suspended' ? 'suspended' : 'active',
    onboardingCompleted: Boolean(doc.onboarding_completed),
    trustScore: doc.trust_score ?? 90,
    notificationPreferences: {
      pushEnabled: doc.notification_preferences?.push_enabled ?? true,
      emailDigest: doc.notification_preferences?.email_digest ?? true,
      matchAlerts: doc.notification_preferences?.match_alerts ?? true,
      verificationAlerts: doc.notification_preferences?.verification_alerts ?? true,
      recoveryAlerts: doc.notification_preferences?.recovery_alerts ?? true,
    },
    privacySettings: {
      fuzzyPublicLocation: doc.privacy_settings?.fuzzy_public_location ?? true,
      hidePhoneUntilVerified: doc.privacy_settings?.hide_phone_until_verified ?? true,
      showProfileBadges: doc.privacy_settings?.show_profile_badges ?? true,
    },
    createdAt: doc.created_at,
  };
}

function validateCredentialsInput(email: string, password?: string): void {
  const trimmedEmail = email.trim();
  if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  if (password !== undefined && password.length < 8) {
    throw new Error('Password must be at least 8 characters long.');
  }
}

function normalizeAuthError(err: unknown): Error {
  const code = (err as { code?: string } | null)?.code ?? '';
  if (code === 'auth/configuration-not-found') {
    return new Error(
      'Firebase Authentication is not enabled yet in Firebase Console for project findbackai-248b0. Open Firebase Console -> Authentication -> Get started, and enable Email/Password and Google sign-in.'
    );
  }
  if (code === 'auth/operation-not-allowed') {
    return new Error(
      'This sign-in provider is disabled in Firebase Console. Enable it under Authentication -> Sign-in method.'
    );
  }
  if (code === 'auth/unauthorized-domain') {
    const currentHost =
      typeof window !== 'undefined' && window.location?.hostname
        ? window.location.hostname
        : 'this domain';
    return new Error(
      `The domain "${currentHost}" is not in Firebase Authorized Domains. Add it under Firebase Console -> Authentication -> Settings -> Authorized domains.`
    );
  }
  if (err instanceof Error) return err;
  return new Error('Authentication failed. Please retry.');
}

export const authService = {
  isLiveAuthEnabled(): boolean {
    return isFirebaseConfigured && firebaseAuth !== null;
  },

  async syncBackendSession(fullName?: string): Promise<UserProfile> {
    const doc = await apiRequest<BackendUserDocument>('/auth/session', {
      method: 'POST',
      body: JSON.stringify(fullName ? { full_name: fullName } : {}),
    });
    return mapBackendUser(doc);
  },

  async loginWithEmail(email: string, password: string): Promise<UserProfile> {
    validateCredentialsInput(email, password);
    if (!firebaseAuth) {
      const role: UserRole = email.toLowerCase().includes('admin') ? 'admin' : 'user';
      const demoProfile: UserProfile = {
        ...(role === 'admin' ? DEMO_ADMIN_USER : DEMO_USER),
        email: email.trim(),
      };
      localStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(demoProfile));
      return demoProfile;
    }

    try {
      await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
      return await this.syncBackendSession();
    } catch (err) {
      throw normalizeAuthError(err);
    }
  },

  async signupWithEmail(
    email: string,
    password: string,
    fullName: string
  ): Promise<UserProfile> {
    validateCredentialsInput(email, password);
    const cleanedName = fullName.trim();
    if (cleanedName.length < 2) {
      throw new Error('Please enter your full name (at least 2 characters).');
    }

    if (!firebaseAuth) {
      const demoProfile: UserProfile = {
        ...DEMO_USER,
        uid: `demo-${Date.now()}`,
        email: email.trim(),
        displayName: cleanedName,
        role: 'user',
        onboardingCompleted: false,
        createdAt: new Date().toISOString(),
      };
      localStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(demoProfile));
      return demoProfile;
    }

    try {
      const cred = await createUserWithEmailAndPassword(firebaseAuth, email.trim(), password);
      await updateProfile(cred.user, { displayName: cleanedName });
      return await this.syncBackendSession(cleanedName);
    } catch (err) {
      throw normalizeAuthError(err);
    }
  },

  async loginWithGoogle(): Promise<UserProfile> {
    if (!firebaseAuth) {
      localStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(DEMO_USER));
      return DEMO_USER;
    }
    try {
      const cred = await signInWithPopup(firebaseAuth, googleAuthProvider);
      return await this.syncBackendSession(cred.user.displayName ?? undefined);
    } catch (err) {
      throw normalizeAuthError(err);
    }
  },

  async sendPasswordReset(email: string): Promise<void> {
    validateCredentialsInput(email);
    if (!firebaseAuth) {
      return;
    }
    try {
      await sendPasswordResetEmail(firebaseAuth, email.trim());
    } catch (err) {
      throw normalizeAuthError(err);
    }
  },

  async updateProfileSettings(patch: Partial<UserProfile>): Promise<UserProfile> {
    if (!firebaseAuth) {
      const current = this.getStoredDemoUser() ?? DEMO_USER;
      // Never allow client-side role elevation
      const { role: _ignoredRole, uid: _ignoredUid, ...safePatch } = patch;
      const updated: UserProfile = { ...current, ...safePatch };
      localStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(updated));
      return updated;
    }

    const payload: Record<string, unknown> = {};
    if (patch.displayName !== undefined) payload.full_name = patch.displayName;
    if (patch.avatarUrl !== undefined) payload.photo_url = patch.avatarUrl;
    if (patch.phone !== undefined) payload.phone = patch.phone;
    if (patch.preferredSafeArea !== undefined)
      payload.preferred_safe_area = patch.preferredSafeArea;
    if (patch.onboardingCompleted !== undefined)
      payload.onboarding_completed = patch.onboardingCompleted;
    if (patch.notificationPreferences) {
      payload.notification_preferences = {
        push_enabled: patch.notificationPreferences.pushEnabled,
        email_digest: patch.notificationPreferences.emailDigest,
        match_alerts: patch.notificationPreferences.matchAlerts,
        verification_alerts: patch.notificationPreferences.verificationAlerts,
        recovery_alerts: patch.notificationPreferences.recoveryAlerts,
      };
    }
    if (patch.privacySettings) {
      payload.privacy_settings = {
        fuzzy_public_location: patch.privacySettings.fuzzyPublicLocation,
        hide_phone_until_verified: patch.privacySettings.hidePhoneUntilVerified,
        show_profile_badges: patch.privacySettings.showProfileBadges,
      };
    }

    const updatedDoc = await apiRequest<BackendUserDocument>('/users/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return mapBackendUser(updatedDoc);
  },

  async logout(): Promise<void> {
    localStorage.removeItem(DEMO_SESSION_KEY);
    if (firebaseAuth) {
      await signOut(firebaseAuth);
    }
  },

  getStoredDemoUser(): UserProfile | null {
    try {
      const raw = localStorage.getItem(DEMO_SESSION_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as UserProfile;
    } catch {
      return null;
    }
  },

  loginAsDemoRole(role: UserRole): UserProfile {
    const profile = role === 'admin' ? DEMO_ADMIN_USER : DEMO_USER;
    localStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(profile));
    return profile;
  },
};

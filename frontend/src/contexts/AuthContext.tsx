import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { onIdTokenChanged } from 'firebase/auth';
import { firebaseAuth, requestFcmDeviceToken } from '@/lib/firebase';
import { registerAuthTokenProvider } from '@/services/apiClient';
import { authService } from '@/services/authService';
import { notificationsService } from '@/services/notificationsService';
import type { UserProfile, UserRole } from '@/types/user';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  isDemoMode: boolean;
  loginWithEmail: (email: string, password: string) => Promise<UserProfile>;
  signupWithEmail: (email: string, password: string, fullName: string) => Promise<UserProfile>;
  loginWithGoogle: () => Promise<UserProfile>;
  sendPasswordReset: (email: string) => Promise<void>;
  loginDemoRole: (role: UserRole) => UserProfile;
  updateProfile: (patch: Partial<UserProfile>) => Promise<UserProfile>;
  registerPushNotifications: () => Promise<boolean>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const isDemoMode = !authService.isLiveAuthEnabled();

  useEffect(() => {
    if (!firebaseAuth) {
      setUser(authService.getStoredDemoUser());
      setLoading(false);
      return;
    }

    registerAuthTokenProvider(async (forceRefresh = false) => {
      const fbUser = firebaseAuth?.currentUser;
      if (!fbUser) return null;
      return fbUser.getIdToken(forceRefresh);
    });

    const unsub = onIdTokenChanged(firebaseAuth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setLoading(false);
        return;
      }
      try {
        const profile = await authService.syncBackendSession();
        setUser(profile);
      } catch {
        setUser(null);
      } finally {
        setLoading(false);
      }
    });

    return () => unsub();
  }, []);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    const profile = await authService.loginWithEmail(email, password);
    setUser(profile);
    return profile;
  }, []);

  const signupWithEmail = useCallback(
    async (email: string, password: string, fullName: string) => {
      const profile = await authService.signupWithEmail(email, password, fullName);
      setUser(profile);
      return profile;
    },
    []
  );

  const loginWithGoogle = useCallback(async () => {
    const profile = await authService.loginWithGoogle();
    setUser(profile);
    return profile;
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    await authService.sendPasswordReset(email);
  }, []);

  const loginDemoRole = useCallback((role: UserRole) => {
    const profile = authService.loginAsDemoRole(role);
    setUser(profile);
    return profile;
  }, []);

  const updateProfile = useCallback(async (patch: Partial<UserProfile>) => {
    // Strip any accidental role tampering on client before sending to backend
    const { role: _ignoredRole, uid: _ignoredUid, ...safePatch } = patch;
    const updated = await authService.updateProfileSettings(safePatch);
    setUser(updated);
    return updated;
  }, []);

  const registerPushNotifications = useCallback(async () => {
    const token = await requestFcmDeviceToken();
    if (!token) return false;
    await notificationsService.registerDevice(token, 'web');
    return true;
  }, []);

  const logout = useCallback(async () => {
    await authService.logout();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isDemoMode,
        loginWithEmail,
        signupWithEmail,
        loginWithGoogle,
        sendPasswordReset,
        loginDemoRole,
        updateProfile,
        registerPushNotifications,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

export type UserRole = 'user' | 'admin';

export type AccountStatus = 'active' | 'suspended';

export interface NotificationPreferences {
  pushEnabled: boolean;
  emailDigest: boolean;
  matchAlerts: boolean;
  verificationAlerts: boolean;
  recoveryAlerts: boolean;
}

export interface PrivacySettings {
  fuzzyPublicLocation: boolean;
  hidePhoneUntilVerified: boolean;
  showProfileBadges: boolean;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  avatarUrl?: string;
  preferredSafeArea?: string;
  role: UserRole;
  status: AccountStatus;
  onboardingCompleted: boolean;
  trustScore: number;
  notificationPreferences: NotificationPreferences;
  privacySettings: PrivacySettings;
  createdAt: string;
}

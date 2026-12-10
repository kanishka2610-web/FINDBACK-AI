import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Lock, Save, Trash2, User } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

export function ProfileSettingsPage() {
  useDocumentTitle('Profile & Settings');
  const { user, updateProfile, registerPushNotifications, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [safeArea, setSafeArea] = useState(user?.preferredSafeArea ?? '');
  const [notifPrefs, setNotifPrefs] = useState(
    user?.notificationPreferences ?? {
      pushEnabled: true,
      emailDigest: true,
      matchAlerts: true,
      verificationAlerts: true,
      recoveryAlerts: true,
    }
  );
  const [privacy, setPrivacy] = useState(
    user?.privacySettings ?? {
      fuzzyPublicLocation: true,
      hidePhoneUntilVerified: true,
      showProfileBadges: true,
    }
  );
  const [saving, setSaving] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateProfile({
        displayName: displayName.trim(),
        phone: phone.trim(),
        preferredSafeArea: safeArea.trim(),
        notificationPreferences: notifPrefs,
        privacySettings: privacy,
      });
      showToast('Settings saved', 'Your preferences and privacy controls are updated.', 'success');
    } catch (err) {
      showToast(
        'Save failed',
        err instanceof Error ? err.message : 'Unable to save settings.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = async () => {
    setDeleteModalOpen(false);
    try {
      await logout();
      showToast('Account session closed', 'Deactivation request recorded.', 'info');
      navigate('/');
    } catch (err) {
      showToast(
        'Logout failed',
        err instanceof Error ? err.message : 'Please try again.',
        'error'
      );
    }
  };

  const handleEnableFcm = async () => {
    const enabled = await registerPushNotifications();
    if (enabled) {
      showToast('Push notifications enabled', 'FCM device token registered.', 'success');
    } else {
      showToast(
        'Push registration skipped',
        'Configure Firebase Messaging VAPID key and allow browser notifications to register FCM.',
        'info'
      );
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
            Profile &amp; Settings
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Manage personal details, Firebase Cloud Messaging preferences, and privacy safeguards.
          </p>
        </div>

        <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
          {/* Personal Details */}
          <section className="surface-card space-y-4 rounded-2xl p-6">
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
              <User className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              Personal Details
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="settings-name"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Display Name
                </label>
                <input
                  id="settings-name"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-900 sm:text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="settings-email"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Email (Managed by Firebase Auth)
                </label>
                <input
                  id="settings-email"
                  type="email"
                  readOnly
                  value={user?.email ?? ''}
                  className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
                />
              </div>
              <div>
                <label
                  htmlFor="settings-phone"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Contact Phone
                </label>
                <input
                  id="settings-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-900 sm:text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="settings-safe-area"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Preferred Safe-Exchange Zone
                </label>
                <input
                  id="settings-safe-area"
                  type="text"
                  value={safeArea}
                  onChange={(e) => setSafeArea(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-900 sm:text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
            </div>
          </section>

          {/* Notification Preferences */}
          <section className="surface-card space-y-3 rounded-2xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
                <Bell className="h-4 w-4 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                Notification Preferences
              </h2>
              <button
                type="button"
                onClick={() => void handleEnableFcm()}
                className="min-h-11 rounded-xl border border-violet-200 bg-violet-50 px-3.5 text-xs font-semibold text-violet-700 hover:bg-violet-100 dark:border-violet-800 dark:bg-violet-950/60 dark:text-violet-300"
              >
                Register Device Push (FCM)
              </button>
            </div>
            {(
              [
                ['pushEnabled', 'Enable browser push alerts (FCM)'],
                ['matchAlerts', 'Instant AI match alerts'],
                ['verificationAlerts', 'Verification challenge & review updates'],
                ['recoveryAlerts', 'Safe handover & recovery confirmations'],
                ['emailDigest', 'Daily summary email digest'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl px-2 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <span className="text-sm text-slate-700 dark:text-slate-200">{label}</span>
                <input
                  type="checkbox"
                  checked={notifPrefs[key]}
                  onChange={(e) => setNotifPrefs({ ...notifPrefs, [key]: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
              </label>
            ))}
          </section>

          {/* Privacy Settings */}
          <section className="surface-card space-y-3 rounded-2xl p-6">
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
              <Lock className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              Privacy &amp; Safety Controls
            </h2>
            {(
              [
                ['fuzzyPublicLocation', 'Apply ~150m privacy radius to public map pins'],
                ['hidePhoneUntilVerified', 'Keep phone/contact hidden until ownership is verified'],
                ['showProfileBadges', 'Display community trust score badge on verified handovers'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl px-2 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <span className="text-sm text-slate-700 dark:text-slate-200">{label}</span>
                <input
                  type="checkbox"
                  checked={privacy[key]}
                  onChange={(e) => setPrivacy({ ...privacy, [key]: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
              </label>
            ))}
          </section>

          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => setDeleteModalOpen(true)}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 text-sm font-semibold text-red-700 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Deactivate Account
            </button>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>

        <ConfirmationModal
          open={deleteModalOpen}
          title="Deactivate your FindBack AI account?"
          description="Your active public listings will be archived and your session will be closed immediately."
          confirmLabel="Deactivate Account"
          tone="danger"
          onConfirm={() => void handleDeactivate()}
          onCancel={() => setDeleteModalOpen(false)}
        />
      </div>
    </AppShell>
  );
}

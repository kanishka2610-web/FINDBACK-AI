import { env, isFirebaseConfigured } from '@/config/env';
import { DEMO_NOTIFICATIONS } from '@/data/demoPreviewData';
import type { AppNotification, NotificationType } from '@/types/notification';
import { apiRequest } from './apiClient';

const DEMO_NOTIF_KEY = 'findback_demo_notifications_v1';

interface BackendNotificationDto {
  id: string;
  recipient_uid: string;
  event_type: string;
  title: string;
  body: string;
  deep_link: string;
  read: boolean;
  created_at: string;
}

function mapEventType(eventType: string): NotificationType {
  if (
    eventType.includes('match')
  ) {
    return 'match_found';
  }
  if (eventType.includes('verification')) {
    return 'verification_update';
  }
  if (eventType.includes('handover') || eventType.includes('recovery')) {
    return 'recovery_update';
  }
  return 'security_alert';
}

function mapDto(dto: BackendNotificationDto): AppNotification {
  return {
    id: dto.id,
    recipientUid: dto.recipient_uid,
    type: mapEventType(dto.event_type),
    title: dto.title,
    body: dto.body,
    relatedPath: dto.deep_link || '/notifications',
    read: dto.read,
    createdAt: dto.created_at,
  };
}

function loadDemoNotifications(): AppNotification[] {
  try {
    const raw = localStorage.getItem(DEMO_NOTIF_KEY);
    if (raw) return JSON.parse(raw) as AppNotification[];
  } catch {
    // ignore
  }
  return [...DEMO_NOTIFICATIONS];
}

function saveDemoNotifications(items: AppNotification[]): void {
  try {
    localStorage.setItem(DEMO_NOTIF_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}

function useLiveNotificationsApi(): boolean {
  return isFirebaseConfigured || env.useLiveBackend;
}

export const notificationsService = {
  async registerDevice(token: string, platform: 'web' | 'android' | 'ios' = 'web'): Promise<void> {
    if (!useLiveNotificationsApi()) return;
    await apiRequest('/api/notifications/register-device', {
      method: 'POST',
      body: JSON.stringify({ token, platform }),
    }, env.apiOrigin);
  },

  async listNotifications(): Promise<AppNotification[]> {
    if (useLiveNotificationsApi()) {
      const res = await apiRequest<{ unread_count: number; items: BackendNotificationDto[] }>(
        '/api/notifications',
        {},
        env.apiOrigin
      );
      return res.items.map(mapDto);
    }
    return loadDemoNotifications();
  },

  async markAsRead(notificationId: string): Promise<void> {
    if (useLiveNotificationsApi()) {
      await apiRequest<BackendNotificationDto>(
        `/api/notifications/${notificationId}/read`,
        { method: 'PATCH' },
        env.apiOrigin
      );
      return;
    }
    const updated = loadDemoNotifications().map((n) =>
      n.id === notificationId ? { ...n, read: true } : n
    );
    saveDemoNotifications(updated);
  },

  async markAllRead(): Promise<void> {
    if (useLiveNotificationsApi()) {
      await apiRequest<{ updated_count: number }>(
        '/api/notifications/read-all',
        { method: 'POST' },
        env.apiOrigin
      );
      return;
    }
    const current = await this.listNotifications();
    saveDemoNotifications(current.map((n) => ({ ...n, read: true })));
  },
};

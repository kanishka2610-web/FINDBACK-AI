export type NotificationType =
  | 'match_found'
  | 'verification_update'
  | 'recovery_update'
  | 'security_alert';

export interface AppNotification {
  id: string;
  recipientUid: string;
  type: NotificationType;
  title: string;
  body: string;
  relatedPath: string;
  read: boolean;
  createdAt: string;
}

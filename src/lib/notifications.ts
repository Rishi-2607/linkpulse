import { getDb, notifications } from '@/db';

export type NotificationKind = 'APPROVAL_NEEDED' | 'PUBLISHED' | 'TOKEN_EXPIRING' | 'ERROR';

/**
 * Persists an in-app notification so LinkPulse alerts users at $0 even without a custom Resend domain.
 */
export async function createNotification(params: {
  userId: string;
  kind: NotificationKind;
  title: string;
  message: string;
  href?: string;
}): Promise<void> {
  try {
    const db = getDb();
    await db.insert(notifications).values({
      userId: params.userId,
      kind: params.kind,
      title: params.title,
      message: params.message,
      href: params.href ?? '/dashboard',
    });
  } catch (err) {
    console.error('Failed to persist notification:', err);
  }
}

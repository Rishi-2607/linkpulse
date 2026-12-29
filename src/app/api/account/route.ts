import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { getDb, users } from '@/db';
import { getAuthenticatedUserId } from '@/lib/auth-session';

/**
 * GDPR / LinkedIn compliance hard-delete: cascades tokens, schedules, jobs, and notifications.
 * Zero object storage cleanup needed because Lean v1 stores zero PNGs.
 */
export async function DELETE() {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getDb();
  await db.delete(users).where(eq(users.id, userId));
  return NextResponse.json({ ok: true });
}

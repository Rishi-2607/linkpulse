import { NextResponse } from 'next/server';
import { eq, isNotNull, and } from 'drizzle-orm';
import { getDb, postJobs, users } from '@/db';
import { getAuthenticatedUserId } from '@/lib/auth-session';
import { createSupabaseStorageAdapter } from '@/lib/storage';

/**
 * GDPR / LinkedIn compliance hard-delete: removes user, cascades tokens/schedules/jobs,
 * and cleans up any active image blobs in Supabase Storage.
 */
export async function DELETE() {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getDb();

  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const mediaRows = await db
      .select({ storageKey: postJobs.imageStorageKey })
      .from(postJobs)
      .where(and(eq(postJobs.userId, userId), isNotNull(postJobs.imageStorageKey)));
    const storage = createSupabaseStorageAdapter();
    for (const row of mediaRows) {
      if (row.storageKey) {
        await storage.deleteImage(row.storageKey).catch(() => {});
      }
    }
  }

  await db.delete(users).where(eq(users.id, userId));
  return NextResponse.json({ ok: true });
}

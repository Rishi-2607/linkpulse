import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { getDb, linkedinConnections, schedules } from '@/db';
import { getAuthenticatedUserId } from '@/lib/auth-session';

export async function POST() {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getDb();
  await db.delete(linkedinConnections).where(eq(linkedinConnections.userId, userId));
  await db
    .update(schedules)
    .set({ enabled: false, updatedAt: new Date() })
    .where(eq(schedules.userId, userId));

  return NextResponse.json({ ok: true });
}

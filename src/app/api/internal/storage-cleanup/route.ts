import { NextResponse } from 'next/server';
import { and, isNotNull, lt, eq } from 'drizzle-orm';
import { getDb, postJobs } from '@/db';
import { verifyQStashRequest } from '@/lib/qstash';
import { createSupabaseStorageAdapter } from '@/lib/storage';

export async function POST(request: Request) {
  const rawBody = await request.text();
  const valid = await verifyQStashRequest(request, rawBody);
  if (!valid) {
    return NextResponse.json({ error: 'Invalid QStash signature.' }, { status: 401 });
  }

  const db = getDb();
  const storage = createSupabaseStorageAdapter();

  const expiredMedia = await db
    .select({ id: postJobs.id, storageKey: postJobs.imageStorageKey })
    .from(postJobs)
    .where(and(isNotNull(postJobs.imageStorageKey), lt(postJobs.imageExpiresAt, new Date())))
    .limit(50);

  let deleted = 0;
  for (const row of expiredMedia) {
    if (!row.storageKey) continue;
    await storage.deleteImage(row.storageKey).catch(() => {});
    await db
      .update(postJobs)
      .set({ imageStorageKey: null, imageUrl: null, updatedAt: new Date() })
      .where(eq(postJobs.id, row.id));
    deleted += 1;
  }

  return NextResponse.json({ ok: true, deleted });
}

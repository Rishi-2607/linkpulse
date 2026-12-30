import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { getDb, postMedia } from '@/db';
import { getAuthenticatedUserId } from '@/lib/auth-session';
import { loadPostMediaBytes } from '@/lib/media';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: 'Invalid media ID.' }, { status: 400 });
  }

  const loaded = await loadPostMediaBytes({ mediaId: id, userId });
  if (!loaded) {
    return NextResponse.json({ error: 'Media not found.' }, { status: 404 });
  }

  return new Response(new Blob([new Uint8Array(loaded.bytes)], { type: loaded.contentType }), {
    headers: {
      'Content-Type': loaded.contentType,
      'Cache-Control': 'private, max-age=86400, stale-while-revalidate=604800',
    },
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const db = getDb();
  await db
    .delete(postMedia)
    .where(and(eq(postMedia.id, id), eq(postMedia.userId, userId)));

  return NextResponse.json({ ok: true });
}

import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { getDb, postJobs, userPreferences } from '@/db';
import { getAuthenticatedUserId } from '@/lib/auth-session';
import { renderBrandCardPng } from '@/lib/ai/card';

/**
 * Re-renders the exact Satori visual card on demand from immutable DB snapshots.
 * Ensures Posted History NEVER shows broken images even after 7-day Supabase blob TTL deletion.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const db = getDb();
  const [job] = await db
    .select()
    .from(postJobs)
    .where(and(eq(postJobs.id, id), eq(postJobs.userId, userId)))
    .limit(1);

  if (!job || !job.cardHeadline) {
    return NextResponse.json({ error: 'Card snapshot not found.' }, { status: 404 });
  }

  if (job.imageModeUsed === 'TEXT_ONLY') {
    return NextResponse.json({ error: 'Post is configured as text-only.' }, { status: 404 });
  }

  let theme = job.brandThemeSnapshot;
  if (!theme) {
    const [prefs] = await db
      .select({ brandTheme: userPreferences.brandTheme })
      .from(userPreferences)
      .where(eq(userPreferences.userId, userId))
      .limit(1);
    theme = prefs?.brandTheme ?? {
      background: '#0F172A',
      surface: '#1E293B',
      accent: '#38BDF8',
      textPrimary: '#FFFFFF',
      textMuted: '#CBD5E1',
      handle: '@linkpulse',
    };
  }

  const png = await renderBrandCardPng({
    category: job.nicheTagsSnapshot[0] ?? 'Tech Trend',
    headline: job.cardHeadline,
    subtext: job.cardSubtext ?? 'Generated with LinkPulse',
    sourceLabel: job.sourceNamesSnapshot[0] ?? 'LinkPulse',
    theme,
  });

  return new Response(new Blob([new Uint8Array(png)], { type: 'image/png' }), {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'private, max-age=86400, stale-while-revalidate=604800',
    },
  });
}

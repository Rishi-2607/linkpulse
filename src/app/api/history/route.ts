import { NextResponse } from 'next/server';
import { and, desc, eq, ilike, or } from 'drizzle-orm';
import { getDb, postJobs } from '@/db';
import { getAuthenticatedUserId } from '@/lib/auth-session';
import { buildLinkedInPermalink } from '@/lib/linkedin/permalink';

function csvEscape(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(request: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const url = new URL(request.url);
  const statusFilter = url.searchParams.get('status') ?? 'ALL';
  const query = (url.searchParams.get('q') ?? '').trim();
  const format = (url.searchParams.get('format') ?? 'json').toLowerCase();

  const conditions = [eq(postJobs.userId, userId)];

  if (statusFilter === 'DRY_RUN') {
    conditions.push(eq(postJobs.isDryRun, true));
  } else if (statusFilter === 'FAILED') {
    conditions.push(
      or(
        eq(postJobs.status, 'FAILED_PERMANENT'),
        eq(postJobs.status, 'AMBIGUOUS_TIMEOUT'),
        eq(postJobs.status, 'PAUSED_AUTH_EXPIRED'),
      )!,
    );
  } else if (statusFilter !== 'ALL') {
    conditions.push(eq(postJobs.status, statusFilter as typeof postJobs.$inferSelect.status));
  }

  if (query) {
    conditions.push(
      or(
        ilike(postJobs.cardHeadline, `%${query}%`),
        ilike(postJobs.content, `%${query}%`),
        ilike(postJobs.sourceTitleSnapshot, `%${query}%`),
      )!,
    );
  }

  const db = getDb();
  const rows = await db
    .select()
    .from(postJobs)
    .where(and(...conditions))
    .orderBy(desc(postJobs.createdAt))
    .limit(200);

  const items = rows.map((r) => ({
    id: r.id,
    status: r.status,
    isDryRun: r.isDryRun,
    topicKind: r.topicKind,
    postFormatUsed: r.postFormatUsed,
    cardHeadline: r.cardHeadline,
    cardSubtext: r.cardSubtext,
    content: r.content,
    altText: r.altText,
    imageUrl: r.mediaId
      ? `/api/media/${r.mediaId}`
      : r.imageModeUsed === 'TEXT_ONLY'
        ? null
        : r.imageUrl ?? (r.cardHeadline ? `/api/jobs/${r.id}/card-preview` : null),
    hasStoredBlob: Boolean(r.mediaId || r.imageStorageKey),
    linkedinPostUrn: r.linkedinPostUrn,
    permalink: buildLinkedInPermalink(r.linkedinPostUrn, r.isDryRun),
    publishModeSnapshot: r.publishModeSnapshot,
    sourceTitleSnapshot: r.sourceTitleSnapshot,
    sourceUrlSnapshot: r.sourceUrlSnapshot,
    sourceNamesSnapshot: r.sourceNamesSnapshot,
    nicheTagsSnapshot: r.nicheTagsSnapshot,
    aiProviderUsed: r.aiProviderUsed,
    imageModeUsed: r.imageModeUsed,
    qualityIssues: r.qualityIssues,
    lastError: r.lastError,
    scheduledForUtc: r.scheduledForUtc,
    publishedAt: r.publishedAt,
    createdAt: r.createdAt,
  }));

  if (format === 'csv') {
    const header = [
      'id',
      'status',
      'isDryRun',
      'headline',
      'mode',
      'aiProvider',
      'imageMode',
      'sourceTitle',
      'sourceUrl',
      'permalink',
      'scheduledForUtc',
      'publishedAt',
      'content',
    ].join(',');
    const lines = items.map((i) =>
      [
        i.id,
        i.status,
        i.isDryRun,
        i.cardHeadline,
        i.publishModeSnapshot,
        i.aiProviderUsed,
        i.imageModeUsed,
        i.sourceTitleSnapshot,
        i.sourceUrlSnapshot,
        i.permalink,
        i.scheduledForUtc.toISOString(),
        i.publishedAt?.toISOString() ?? '',
        i.content,
      ]
        .map(csvEscape)
        .join(','),
    );

    return new Response([header, ...lines].join('\n'), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="linkpulse-history.csv"',
      },
    });
  }

  return NextResponse.json({ items, total: items.length });
}

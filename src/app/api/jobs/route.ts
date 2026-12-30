import { NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, postJobs, postMedia } from '@/db';
import { getAuthenticatedUserId } from '@/lib/auth-session';
import { checkGenerationRateLimit } from '@/lib/rate-limit';
import { isSafePublicUrl } from '@/lib/trends/sources';
import { enqueueInternalJob } from '@/lib/qstash';
import { ALL_POST_FORMATS, IMAGE_MODES } from '@/lib/post-formats';

const optionalUrlSchema = z
  .union([
    z.literal(''),
    z.string().url().refine(isSafePublicUrl, 'URL must be a safe public HTTP(S) address.'),
  ])
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : undefined));

const createJobSchema = z.object({
  topicId: z.string().uuid().optional(),
  topicKind: z.enum(['TRENDING', 'CUSTOM']).optional(),
  postFormat: z.enum(ALL_POST_FORMATS).optional(),
  imageMode: z.enum(IMAGE_MODES).optional(),
  mediaId: z.string().uuid().nullable().optional(),
  reviewMode: z.enum(['MANUAL', 'AUTO']).optional(),
  categories: z.array(z.string().min(2).max(32)).max(6).optional(),
  customTopic: z
    .object({
      title: z.string().min(3).max(200),
      summary: z.string().max(1200).default(''),
      notes: z.string().max(3000).optional(),
      url: optionalUrlSchema,
      categories: z.array(z.string().min(2).max(32)).max(6).optional(),
      sourceName: z.string().max(60).optional(),
    })
    .optional(),
});

function resolveJobImageUrl(row: typeof postJobs.$inferSelect): string | null {
  if (row.mediaId) return `/api/media/${row.mediaId}`;
  if (row.imageModeUsed === 'TEXT_ONLY' || row.requestedImageMode === 'TEXT_ONLY') return null;
  if (row.imageUrl) return row.imageUrl;
  if (row.cardHeadline) return `/api/jobs/${row.id}/card-preview`;
  return null;
}

export async function GET() {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getDb();
  const rows = await db
    .select()
    .from(postJobs)
    .where(eq(postJobs.userId, userId))
    .orderBy(desc(postJobs.createdAt))
    .limit(50);

  return NextResponse.json({
    jobs: rows.map((r) => ({
      ...r,
      imageUrl: resolveJobImageUrl(r),
      hasCustomMedia: Boolean(r.mediaId),
    })),
  });
}

export async function POST(request: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const allowed = await checkGenerationRateLimit(userId, 15);
  if (!allowed) {
    return NextResponse.json(
      { error: 'Daily generation limit reached on shared keys. Add a BYOK key in Settings for more.' },
      { status: 429 },
    );
  }

  const parsed = createJobSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const db = getDb();

  // Verify ownership of uploaded mediaId before attaching to job
  let verifiedMediaId: string | null = null;
  if (parsed.data.mediaId) {
    const [mediaRow] = await db
      .select({ id: postMedia.id })
      .from(postMedia)
      .where(and(eq(postMedia.id, parsed.data.mediaId), eq(postMedia.userId, userId)))
      .limit(1);
    if (!mediaRow) {
      return NextResponse.json({ error: 'Uploaded image not found.' }, { status: 404 });
    }
    verifiedMediaId = mediaRow.id;
  }

  const topicKind: 'TRENDING' | 'CUSTOM' =
    parsed.data.topicKind ??
    (parsed.data.customTopic && !parsed.data.customTopic.sourceName ? 'CUSTOM' : 'TRENDING');

  const combinedNotes =
    parsed.data.customTopic?.notes?.trim() ||
    parsed.data.customTopic?.summary?.trim() ||
    null;

  const categories =
    parsed.data.customTopic?.categories ??
    parsed.data.categories ??
    [];

  const requestedImageMode = verifiedMediaId
    ? 'CUSTOM_UPLOAD'
    : parsed.data.imageMode ?? 'AI_IMAGE';

  const scheduledForUtc = new Date(Date.now() + 60 * 60 * 1000);
  const idempotencyKey = `manual:${userId}:${Date.now()}`;

  const [created] = await db
    .insert(postJobs)
    .values({
      userId,
      topicId: parsed.data.topicId ?? null,
      mediaId: verifiedMediaId,
      topicKind,
      customNotes: combinedNotes,
      postFormatRequested: parsed.data.postFormat ?? 'RANDOM',
      approvalModeOverride: parsed.data.reviewMode ?? null,
      requestedImageMode,
      idempotencyKey,
      scheduledForUtc,
      status: 'SCHEDULED',
      sourceTitleSnapshot: parsed.data.customTopic?.title ?? null,
      sourceUrlSnapshot: parsed.data.customTopic?.url ?? null,
      sourceNamesSnapshot: parsed.data.customTopic?.sourceName
        ? [parsed.data.customTopic.sourceName]
        : topicKind === 'CUSTOM'
          ? [parsed.data.customTopic?.url ? 'Custom Link' : 'Custom Topic']
          : [],
      nicheTagsSnapshot: categories,
    })
    .returning({ id: postJobs.id });

  if (!created) {
    return NextResponse.json({ error: 'Failed to create draft job.' }, { status: 500 });
  }

  const enqueueResult = await enqueueInternalJob({
    path: '/api/internal/draft-generate',
    body: {
      jobId: created.id,
      ...(parsed.data.customTopic
        ? {
            customTopic: {
              title: parsed.data.customTopic.title,
              summary: parsed.data.customTopic.summary,
              notes: parsed.data.customTopic.notes,
              url: parsed.data.customTopic.url,
              categories,
            },
          }
        : {}),
    },
    deduplicationId: `draft-${created.id}`,
  });

  return NextResponse.json(
    {
      ok: true,
      jobId: created.id,
      executionMode: enqueueResult.mode ?? 'qstash',
      reviewMode: parsed.data.reviewMode ?? null,
    },
    { status: 202 },
  );
}

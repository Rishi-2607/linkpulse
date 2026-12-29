import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, postJobs } from '@/db';
import { getAuthenticatedUserId } from '@/lib/auth-session';
import { checkGenerationRateLimit } from '@/lib/rate-limit';
import { isSafePublicUrl } from '@/lib/trends/sources';
import { enqueueInternalJob } from '@/lib/qstash';

const createJobSchema = z.object({
  topicId: z.string().uuid().optional(),
  customTopic: z
    .object({
      title: z.string().min(4).max(200),
      summary: z.string().max(600).default(''),
      url: z.string().url().refine(isSafePublicUrl, 'URL must be a safe public HTTP(S) address.'),
    })
    .optional(),
});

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
      imageUrl: r.imageUrl ?? (r.cardHeadline ? `/api/jobs/${r.id}/card-preview` : null),
    })),
  });
}

export async function POST(request: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const allowed = await checkGenerationRateLimit(userId, 5);
  if (!allowed) {
    return NextResponse.json(
      { error: 'Daily generation limit reached (5/day on shared keys). Add a BYOK key in Settings for more.' },
      { status: 429 },
    );
  }

  const parsed = createJobSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const db = getDb();
  const scheduledForUtc = new Date(Date.now() + 60 * 60 * 1000);
  const idempotencyKey = `manual:${userId}:${Date.now()}`;

  const [created] = await db
    .insert(postJobs)
    .values({
      userId,
      topicId: parsed.data.topicId ?? null,
      idempotencyKey,
      scheduledForUtc,
      status: 'SCHEDULED',
      sourceTitleSnapshot: parsed.data.customTopic?.title ?? null,
      sourceUrlSnapshot: parsed.data.customTopic?.url ?? null,
    })
    .returning({ id: postJobs.id });

  if (!created) {
    return NextResponse.json({ error: 'Failed to create draft job.' }, { status: 500 });
  }

  await enqueueInternalJob({
    path: '/api/internal/draft-generate',
    body: {
      jobId: created.id,
      ...(parsed.data.customTopic ? { customTopic: parsed.data.customTopic } : {}),
    },
    deduplicationId: `draft-${created.id}`,
  });

  return NextResponse.json({ ok: true, jobId: created.id }, { status: 202 });
}

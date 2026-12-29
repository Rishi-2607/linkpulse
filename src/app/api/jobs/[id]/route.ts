import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, postJobs } from '@/db';
import { getAuthenticatedUserId } from '@/lib/auth-session';
import { enqueueInternalJob } from '@/lib/qstash';

const actionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('edit'),
    content: z.string().min(1).max(3000),
    altText: z.string().max(300).optional(),
  }),
  z.object({ action: z.literal('approve') }),
  z.object({ action: z.literal('publish_now') }),
  z.object({ action: z.literal('skip') }),
  z.object({ action: z.literal('resolve_published') }),
  z.object({ action: z.literal('repost') }),
]);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const parsed = actionSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const db = getDb();
  const [job] = await db
    .select()
    .from(postJobs)
    .where(and(eq(postJobs.id, id), eq(postJobs.userId, userId)))
    .limit(1);

  if (!job) {
    return NextResponse.json({ error: 'Post job not found.' }, { status: 404 });
  }

  const data = parsed.data;

  if (data.action === 'edit') {
    const [updated] = await db
      .update(postJobs)
      .set({
        content: data.content,
        ...(data.altText !== undefined ? { altText: data.altText } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(postJobs.id, id), eq(postJobs.userId, userId)))
      .returning();
    return NextResponse.json({ ok: true, job: updated });
  }

  if (data.action === 'approve') {
    const [updated] = await db
      .update(postJobs)
      .set({ status: 'APPROVED', approvedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(postJobs.id, id), eq(postJobs.userId, userId)))
      .returning();

    await enqueueInternalJob({
      path: '/api/internal/post-publish',
      body: { jobId: id },
      notBeforeUnix: Math.floor(job.scheduledForUtc.getTime() / 1000),
      deduplicationId: `publish-${id}`,
    });

    return NextResponse.json({ ok: true, job: updated });
  }

  if (data.action === 'publish_now') {
    const [updated] = await db
      .update(postJobs)
      .set({ status: 'APPROVED', approvedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(postJobs.id, id), eq(postJobs.userId, userId)))
      .returning();

    await enqueueInternalJob({
      path: '/api/internal/post-publish',
      body: { jobId: id },
      deduplicationId: `publish-now-${id}-${Date.now()}`,
    });

    return NextResponse.json({ ok: true, job: updated });
  }

  if (data.action === 'skip') {
    const [updated] = await db
      .update(postJobs)
      .set({ status: 'SKIPPED', updatedAt: new Date() })
      .where(and(eq(postJobs.id, id), eq(postJobs.userId, userId)))
      .returning();
    return NextResponse.json({ ok: true, job: updated });
  }

  if (data.action === 'resolve_published') {
    const [updated] = await db
      .update(postJobs)
      .set({
        status: 'PUBLISHED',
        publishedAt: job.publishedAt ?? new Date(),
        lastError: null,
        updatedAt: new Date(),
      })
      .where(and(eq(postJobs.id, id), eq(postJobs.userId, userId)))
      .returning();
    return NextResponse.json({ ok: true, job: updated });
  }

  // Repost clones immutable snapshot into a fresh editable draft in /queue
  const [cloned] = await db
    .insert(postJobs)
    .values({
      userId,
      topicId: job.topicId,
      idempotencyKey: `repost:${userId}:${job.id}:${Date.now()}`,
      scheduledForUtc: new Date(Date.now() + 2 * 60 * 60 * 1000),
      status: 'AWAITING_APPROVAL',
      content: job.content,
      altText: job.altText,
      cardHeadline: job.cardHeadline,
      cardSubtext: job.cardSubtext,
      imagePrompt: job.imagePrompt,
      publishModeSnapshot: 'MANUAL',
      sourceTitleSnapshot: job.sourceTitleSnapshot,
      sourceUrlSnapshot: job.sourceUrlSnapshot,
      sourceNamesSnapshot: job.sourceNamesSnapshot,
      nicheTagsSnapshot: job.nicheTagsSnapshot,
      aiProviderUsed: job.aiProviderUsed,
      imageModeUsed: job.imageModeUsed,
      brandThemeSnapshot: job.brandThemeSnapshot,
    })
    .returning();

  return NextResponse.json({ ok: true, job: cloned }, { status: 201 });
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
    .delete(postJobs)
    .where(and(eq(postJobs.id, id), eq(postJobs.userId, userId)));

  return NextResponse.json({ ok: true });
}

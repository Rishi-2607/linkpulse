import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, postJobs, postMedia, userAiCredentials, userPreferences } from '@/db';
import { getAuthenticatedUserId } from '@/lib/auth-session';
import { decryptSecret } from '@/lib/crypto';
import { enqueueInternalJob } from '@/lib/qstash';
import { generatePostVisual } from '@/lib/ai/image';
import { savePostMedia } from '@/lib/media';
import { buildLinkedInPermalink } from '@/lib/linkedin/permalink';
import {
  ALL_POST_FORMATS,
  IMAGE_MODES,
  isConcretePostFormat,
  type ConcretePostFormat,
  type ImageMode,
} from '@/lib/post-formats';

const actionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('edit'),
    content: z.string().min(1).max(3000),
    altText: z.string().max(300).optional(),
    cardHeadline: z.string().min(2).max(90).optional(),
    cardSubtext: z.string().max(160).optional(),
  }),
  z.object({ action: z.literal('approve') }),
  z.object({ action: z.literal('publish_now') }),
  z.object({ action: z.literal('skip') }),
  z.object({ action: z.literal('resolve_published') }),
  z.object({ action: z.literal('repost') }),
  z.object({
    action: z.literal('attach_media'),
    mediaId: z.string().uuid(),
  }),
  z.object({
    action: z.literal('remove_media'),
    fallbackMode: z.enum(['CARD', 'TEXT_ONLY']).default('CARD'),
  }),
  z.object({
    action: z.literal('set_image_mode'),
    imageMode: z.enum(IMAGE_MODES),
  }),
  z.object({
    action: z.literal('regenerate_image'),
    imageMode: z.enum(['HYBRID', 'AI_IMAGE', 'CARD']).optional(),
    content: z.string().max(3000).optional(),
  }),
  z.object({
    action: z.literal('regenerate_draft'),
    postFormat: z.enum(ALL_POST_FORMATS),
  }),
]);

function withResolvedImageUrl(job: typeof postJobs.$inferSelect) {
  const imageUrl = job.mediaId
    ? `/api/media/${job.mediaId}`
    : job.imageModeUsed === 'TEXT_ONLY' || job.requestedImageMode === 'TEXT_ONLY'
      ? null
      : job.imageUrl ?? (job.cardHeadline ? `/api/jobs/${job.id}/card-preview` : null);
  return {
    ...job,
    imageUrl,
    hasCustomMedia: Boolean(job.mediaId),
    permalink: buildLinkedInPermalink(job.linkedinPostUrn, job.isDryRun),
  };
}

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

  if (!job) {
    return NextResponse.json({ error: 'Post job not found.' }, { status: 404 });
  }

  return NextResponse.json({ job: withResolvedImageUrl(job) });
}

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
        ...(data.cardHeadline !== undefined ? { cardHeadline: data.cardHeadline } : {}),
        ...(data.cardSubtext !== undefined ? { cardSubtext: data.cardSubtext } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(postJobs.id, id), eq(postJobs.userId, userId)))
      .returning();
    return NextResponse.json({ ok: true, job: updated ? withResolvedImageUrl(updated) : null });
  }

  if (data.action === 'attach_media') {
    const [media] = await db
      .select({ id: postMedia.id })
      .from(postMedia)
      .where(and(eq(postMedia.id, data.mediaId), eq(postMedia.userId, userId)))
      .limit(1);
    if (!media) {
      return NextResponse.json({ error: 'Uploaded image not found.' }, { status: 404 });
    }
    const [updated] = await db
      .update(postJobs)
      .set({
        mediaId: media.id,
        imageModeUsed: 'CUSTOM_UPLOAD',
        requestedImageMode: 'CUSTOM_UPLOAD',
        updatedAt: new Date(),
      })
      .where(and(eq(postJobs.id, id), eq(postJobs.userId, userId)))
      .returning();
    return NextResponse.json({ ok: true, job: updated ? withResolvedImageUrl(updated) : null });
  }

  if (data.action === 'remove_media') {
    const [updated] = await db
      .update(postJobs)
      .set({
        mediaId: null,
        imageModeUsed: data.fallbackMode,
        requestedImageMode: data.fallbackMode,
        updatedAt: new Date(),
      })
      .where(and(eq(postJobs.id, id), eq(postJobs.userId, userId)))
      .returning();
    return NextResponse.json({ ok: true, job: updated ? withResolvedImageUrl(updated) : null });
  }

  if (data.action === 'set_image_mode') {
    const [updated] = await db
      .update(postJobs)
      .set({
        ...(data.imageMode === 'TEXT_ONLY' || data.imageMode === 'CARD' ? { mediaId: null } : {}),
        imageModeUsed: data.imageMode,
        requestedImageMode: data.imageMode,
        updatedAt: new Date(),
      })
      .where(and(eq(postJobs.id, id), eq(postJobs.userId, userId)))
      .returning();
    return NextResponse.json({ ok: true, job: updated ? withResolvedImageUrl(updated) : null });
  }

  if (data.action === 'regenerate_image') {
    const [prefs] = await db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, userId))
      .limit(1);

    const theme = job.brandThemeSnapshot ?? prefs?.brandTheme ?? {
      background: '#0F172A',
      surface: '#1E293B',
      accent: '#38BDF8',
      textPrimary: '#FFFFFF',
      textMuted: '#CBD5E1',
      handle: '@linkpulse',
    };

    const targetMode: ImageMode = data.imageMode ?? (
      job.imageModeUsed === 'AI_IMAGE' || job.imageModeUsed === 'HYBRID' || job.imageModeUsed === 'CARD'
        ? job.imageModeUsed
        : 'AI_IMAGE'
    );

    // Load BYOK Cloudflare creds if present
    let cfAccount: string | undefined;
    let cfToken: string | undefined;
    const [cfCred] = await db
      .select()
      .from(userAiCredentials)
      .where(and(eq(userAiCredentials.userId, userId), eq(userAiCredentials.provider, 'cloudflare')))
      .limit(1);
    if (cfCred?.isValid) {
      try {
        cfToken = decryptSecret(cfCred.encryptedApiKey, cfCred.encryptionKeyVersion);
        cfAccount = cfCred.accountId ?? undefined;
      } catch {
        // Fallback to env keys
      }
    }

    const postContent = data.content ?? job.content ?? job.cardSubtext ?? '';
    const postFormat: ConcretePostFormat | null = isConcretePostFormat(job.postFormatUsed)
      ? job.postFormatUsed
      : null;

    const visual = await generatePostVisual({
      mode: targetMode,
      category: job.nicheTagsSnapshot[0] ?? 'tech',
      headline: job.cardHeadline ?? job.sourceTitleSnapshot ?? 'Tech Insight',
      subtext: job.cardSubtext ?? 'Generated with LinkPulse',
      sourceLabel: job.sourceNamesSnapshot[0] ?? (job.topicKind === 'CUSTOM' ? 'Original Post' : 'LinkPulse'),
      topicTitle: job.sourceTitleSnapshot ?? job.cardHeadline,
      postContent,
      postFormat,
      imagePrompt: '', // Rebuild prompt directly from current topic + edited content
      theme,
      cloudflareAccountId: cfAccount,
      cloudflareApiToken: cfToken,
    });

    let newMediaId: string | null = null;
    let effectiveMode: ImageMode = targetMode;

    if (visual) {
      if (visual.source === 'satori-card') {
        effectiveMode = 'CARD';
      } else {
        const stored = await savePostMedia({
          userId,
          kind: 'AI_GENERATED',
          bytes: visual.bytes,
          originalFilename: `regen-${job.id}.${visual.contentType === 'image/jpeg' ? 'jpg' : 'png'}`,
        });
        newMediaId = stored.id;
      }
    }

    const [updated] = await db
      .update(postJobs)
      .set({
        ...(data.content ? { content: data.content } : {}),
        mediaId: newMediaId,
        imageModeUsed: effectiveMode,
        requestedImageMode: effectiveMode,
        imagePrompt: visual?.promptUsed ?? job.imagePrompt,
        updatedAt: new Date(),
      })
      .where(and(eq(postJobs.id, id), eq(postJobs.userId, userId)))
      .returning();

    return NextResponse.json({
      ok: true,
      imageSource: visual?.source ?? 'none',
      job: updated ? withResolvedImageUrl(updated) : null,
    });
  }

  if (data.action === 'regenerate_draft') {
    const [updated] = await db
      .update(postJobs)
      .set({
        status: 'SCHEDULED',
        postFormatRequested: data.postFormat,
        approvalModeOverride: 'MANUAL',
        lastError: null,
        qualityIssues: [],
        updatedAt: new Date(),
      })
      .where(and(eq(postJobs.id, id), eq(postJobs.userId, userId)))
      .returning();

    await enqueueInternalJob({
      path: '/api/internal/draft-generate',
      body: { jobId: id },
      deduplicationId: `redraft-${id}-${Date.now()}`,
    });

    return NextResponse.json({ ok: true, job: updated ? withResolvedImageUrl(updated) : null });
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

    return NextResponse.json({ ok: true, job: updated ? withResolvedImageUrl(updated) : null });
  }

  if (data.action === 'publish_now') {
    const [updated] = await db
      .update(postJobs)
      .set({ status: 'APPROVED', approvedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(postJobs.id, id), eq(postJobs.userId, userId)))
      .returning();

    const enqueueResult = await enqueueInternalJob({
      path: '/api/internal/post-publish',
      body: { jobId: id },
      deduplicationId: `publish-now-${id}-${Date.now()}`,
    });

    return NextResponse.json({
      ok: true,
      enqueueMode: enqueueResult.mode ?? 'qstash',
      job: updated ? withResolvedImageUrl(updated) : null,
    });
  }

  if (data.action === 'skip') {
    const [updated] = await db
      .update(postJobs)
      .set({ status: 'SKIPPED', updatedAt: new Date() })
      .where(and(eq(postJobs.id, id), eq(postJobs.userId, userId)))
      .returning();
    return NextResponse.json({ ok: true, job: updated ? withResolvedImageUrl(updated) : null });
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
    return NextResponse.json({ ok: true, job: updated ? withResolvedImageUrl(updated) : null });
  }

  // Repost clones immutable snapshot into a fresh editable draft in /queue
  const [cloned] = await db
    .insert(postJobs)
    .values({
      userId,
      topicId: job.topicId,
      mediaId: job.mediaId,
      topicKind: job.topicKind,
      customNotes: job.customNotes,
      postFormatRequested: job.postFormatRequested,
      postFormatUsed: job.postFormatUsed,
      approvalModeOverride: 'MANUAL',
      requestedImageMode: job.imageModeUsed ?? job.requestedImageMode,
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

  return NextResponse.json({ ok: true, job: cloned ? withResolvedImageUrl(cloned) : null }, { status: 201 });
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

import { NextResponse } from 'next/server';
import { and, desc, eq, gt, isNotNull } from 'drizzle-orm';
import { z } from 'zod';
import {
  getDb,
  linkedinConnections,
  postJobs,
  trendTopics,
  userAiCredentials,
  userPreferences,
  users,
} from '@/db';
import { decryptSecret } from '@/lib/crypto';
import { enqueueInternalJob, verifyQStashRequest } from '@/lib/qstash';
import { generatePostDraft } from '@/lib/ai/text';
import { generatePostVisual } from '@/lib/ai/image';
import { formatLinkedInPost } from '@/lib/linkedin/commentary';
import { createSupabaseStorageAdapter } from '@/lib/storage';
import { sendApprovalEmail } from '@/lib/email';
import { createNotification } from '@/lib/notifications';

const bodySchema = z.object({
  jobId: z.string().uuid(),
  customTopic: z
    .object({
      title: z.string().min(4).max(200),
      summary: z.string().max(600).default(''),
      url: z.string().url(),
    })
    .optional(),
});

export async function POST(request: Request) {
  const rawBody = await request.text();
  const valid = await verifyQStashRequest(request, rawBody);
  if (!valid) {
    return NextResponse.json({ error: 'Invalid QStash signature.' }, { status: 401 });
  }

  const parsed = bodySchema.safeParse(JSON.parse(rawBody || '{}'));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid payload.' }, { status: 400 });
  }

  const db = getDb();
  const [claimed] = await db
    .update(postJobs)
    .set({ status: 'GENERATING', updatedAt: new Date() })
    .where(and(eq(postJobs.id, parsed.data.jobId), eq(postJobs.status, 'SCHEDULED')))
    .returning();

  if (!claimed) {
    return NextResponse.json({ ok: true, skipped: true });
  }

  const [user] = await db.select().from(users).where(eq(users.id, claimed.userId)).limit(1);
  const [prefs] = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, claimed.userId))
    .limit(1);
  const [conn] = await db
    .select()
    .from(linkedinConnections)
    .where(eq(linkedinConnections.userId, claimed.userId))
    .limit(1);

  if (!user || !prefs) {
    await db
      .update(postJobs)
      .set({ status: 'FAILED_PERMANENT', lastError: 'User or preferences missing.', updatedAt: new Date() })
      .where(eq(postJobs.id, claimed.id));
    return NextResponse.json({ ok: false });
  }

  if (conn && (conn.status === 'EXPIRED' || conn.status === 'REVOKED')) {
    await db
      .update(postJobs)
      .set({ status: 'PAUSED_AUTH_EXPIRED', lastError: 'Reconnect LinkedIn to resume.', updatedAt: new Date() })
      .where(eq(postJobs.id, claimed.id));
    return NextResponse.json({ ok: false, status: 'PAUSED_AUTH_EXPIRED' });
  }

  // Pick topic (custom topic override, pre-selected topicId, or best unseen trend matching user niches)
  let topicTitle = parsed.data.customTopic?.title ?? '';
  let topicSummary = parsed.data.customTopic?.summary ?? '';
  let topicUrl = parsed.data.customTopic?.url ?? '';
  let sourceNames: string[] = parsed.data.customTopic ? ['Custom URL'] : [];
  let nicheTags: string[] = ['tech'];
  let selectedTopicId: string | null = claimed.topicId;

  if (!topicTitle) {
    if (claimed.topicId) {
      const [explicitTopic] = await db
        .select()
        .from(trendTopics)
        .where(eq(trendTopics.id, claimed.topicId))
        .limit(1);
      if (explicitTopic) {
        topicTitle = explicitTopic.title;
        topicSummary = explicitTopic.summary;
        topicUrl = explicitTopic.canonicalUrl;
        sourceNames = explicitTopic.sources.map((s) => s.name);
        nicheTags = explicitTopic.nicheTags;
      }
    }

    if (!topicTitle) {
      const recentPosted = await db
        .select({ topicId: postJobs.topicId })
        .from(postJobs)
        .where(
          and(
            eq(postJobs.userId, claimed.userId),
            isNotNull(postJobs.topicId),
            gt(postJobs.createdAt, new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)),
          ),
        );
      const excludedIds = new Set(recentPosted.map((r) => r.topicId).filter(Boolean));
      const userNiches = new Set(prefs.niches.map((n) => n.toLowerCase()));

      const candidates = await db
        .select()
        .from(trendTopics)
        .where(gt(trendTopics.expiresAt, new Date()))
        .orderBy(desc(trendTopics.score))
        .limit(40);

      const bestMatch =
        candidates.find(
          (c) => !excludedIds.has(c.id) && c.nicheTags.some((t) => userNiches.has(t.toLowerCase())),
        ) ?? candidates.find((c) => !excludedIds.has(c.id));

      if (!bestMatch) {
        await db
          .update(postJobs)
          .set({ status: 'SKIPPED', lastError: 'No fresh trending topic available.', updatedAt: new Date() })
          .where(eq(postJobs.id, claimed.id));
        return NextResponse.json({ ok: true, skipped: true, reason: 'no_topic' });
      }

      selectedTopicId = bestMatch.id;
      topicTitle = bestMatch.title;
      topicSummary = bestMatch.summary;
      topicUrl = bestMatch.canonicalUrl;
      sourceNames = bestMatch.sources.map((s) => s.name);
      nicheTags = bestMatch.nicheTags;
    }
  }

  // Resolve optional user BYOK credentials
  const userCredRows = await db
    .select()
    .from(userAiCredentials)
    .where(and(eq(userAiCredentials.userId, claimed.userId), eq(userAiCredentials.isValid, true)));

  const credentials: {
    geminiApiKey?: string;
    groqApiKey?: string;
    cloudflareAccountId?: string;
    cloudflareApiToken?: string;
  } = {};

  for (const row of userCredRows) {
    try {
      const secret = decryptSecret(row.encryptedApiKey, row.encryptionKeyVersion);
      if (row.provider === 'gemini') credentials.geminiApiKey = secret;
      if (row.provider === 'groq') credentials.groqApiKey = secret;
      if (row.provider === 'cloudflare') {
        credentials.cloudflareApiToken = secret;
        credentials.cloudflareAccountId = row.accountId ?? undefined;
      }
    } catch {
      // Ignore corrupt BYOK key and fall back gracefully
    }
  }

  try {
    const { draft, providerUsed, qualityIssues } = await generatePostDraft({
      topicTitle,
      topicSummary,
      topicUrl,
      sourceNames,
      nicheTags,
      tone: prefs.tone,
      customInstructions: prefs.customInstructions,
      bannedPhrases: prefs.bannedPhrases,
      credentials,
    });

    const formatted = formatLinkedInPost({
      hook: draft.hook,
      body: draft.body,
      cta: draft.cta,
      hashtags: draft.hashtags,
      sourceUrl: topicUrl,
      includeSourceLink: prefs.includeSourceLink,
    });

    let imageUrl: string | null = null;
    let imageStorageKey: string | null = null;
    let imageExpiresAt: Date | null = null;

    const visual = await generatePostVisual({
      mode: prefs.imageMode,
      category: nicheTags[0] ?? 'Tech',
      headline: draft.cardHeadline,
      subtext: draft.cardSubtext,
      sourceLabel: sourceNames[0] ?? 'Trending Tech',
      imagePrompt: draft.imagePrompt,
      theme: prefs.brandTheme,
      cloudflareAccountId: credentials.cloudflareAccountId,
      cloudflareApiToken: credentials.cloudflareApiToken,
    }).catch(() => null);

    if (visual && process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const storage = createSupabaseStorageAdapter();
      const uploaded = await storage
        .uploadImage(`cards/${claimed.userId}/${claimed.id}.png`, visual.bytes, visual.contentType)
        .catch(() => null);
      if (uploaded) {
        imageUrl = uploaded.publicUrl;
        imageStorageKey = uploaded.storageKey;
        imageExpiresAt = uploaded.expiresAt;
      }
    }

    const flagged = draft.safetyCheck.containsUnverifiedClaim || qualityIssues.length > 0;
    const nextStatus =
      prefs.approvalMode === 'AUTO' && !flagged ? 'APPROVED' : 'AWAITING_APPROVAL';

    await db
      .update(postJobs)
      .set({
        topicId: selectedTopicId,
        status: nextStatus,
        content: formatted.plainText,
        altText: draft.altText,
        cardHeadline: draft.cardHeadline,
        cardSubtext: draft.cardSubtext,
        imagePrompt: draft.imagePrompt,
        imageUrl,
        imageStorageKey,
        imageExpiresAt,
        publishModeSnapshot: prefs.approvalMode,
        sourceTitleSnapshot: topicTitle,
        sourceUrlSnapshot: topicUrl,
        sourceNamesSnapshot: sourceNames,
        nicheTagsSnapshot: nicheTags,
        aiProviderUsed: providerUsed,
        imageModeUsed: prefs.imageMode,
        brandThemeSnapshot: prefs.brandTheme,
        qualityIssues,
        approvedAt: nextStatus === 'APPROVED' ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(postJobs.id, claimed.id));

    if (nextStatus === 'AWAITING_APPROVAL') {
      await createNotification({
        userId: claimed.userId,
        kind: 'APPROVAL_NEEDED',
        title: `Draft ready: ${draft.cardHeadline}`,
        message: flagged
          ? 'Safety/quality review flagged this draft—please inspect before approving.'
          : 'Review, edit, or approve your scheduled LinkedIn post.',
        href: `/queue?job=${claimed.id}`,
      });
      await sendApprovalEmail({
        to: user.email,
        jobId: claimed.id,
        headline: draft.cardHeadline,
        previewText: formatted.plainText,
        scheduledForUtc: claimed.scheduledForUtc,
      }).catch(() => {});
    } else {
      await enqueueInternalJob({
        path: '/api/internal/post-publish',
        body: { jobId: claimed.id },
        notBeforeUnix: Math.floor(claimed.scheduledForUtc.getTime() / 1000),
        deduplicationId: `publish-${claimed.id}`,
      });
    }

    return NextResponse.json({
      ok: true,
      jobId: claimed.id,
      status: nextStatus,
      providerUsed,
      flagged,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db
      .update(postJobs)
      .set({
        status: 'FAILED_PERMANENT',
        attempts: claimed.attempts + 1,
        lastError: message,
        updatedAt: new Date(),
      })
      .where(eq(postJobs.id, claimed.id));
    await createNotification({
      userId: claimed.userId,
      kind: 'ERROR',
      title: 'Draft generation failed',
      message,
      href: `/history`,
    });
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

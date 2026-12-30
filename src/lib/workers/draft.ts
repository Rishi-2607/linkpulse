import { and, desc, eq, gt, inArray, isNotNull } from 'drizzle-orm';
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
import { enqueueInternalJob } from '@/lib/qstash';
import { generatePostDraft, type TextGenerationCredentials } from '@/lib/ai/text';
import { generatePostVisual } from '@/lib/ai/image';
import { savePostMedia } from '@/lib/media';
import { formatLinkedInPost } from '@/lib/linkedin/commentary';
import { evaluatePublishGate } from '@/lib/gate';
import { createNotification } from '@/lib/notifications';
import { aggregateTrendingTopics } from '@/lib/trends';
import { canonicalizeUrl } from '@/lib/trends/sources';
import { inferNicheTags } from '@/lib/trends/scorer';
import {
  POST_FORMAT_META,
  resolvePostFormat,
  type ImageMode,
  type PostFormat,
} from '@/lib/post-formats';

export interface CustomTopicPayload {
  title: string;
  summary?: string;
  notes?: string;
  url?: string;
  categories?: string[];
}

export interface DraftWorkerResult {
  ok: boolean;
  jobId?: string;
  skipped?: boolean;
  status?: string;
  gatePassed?: boolean;
  postFormatUsed?: string;
  providerUsed?: string;
  imageModeUsed?: string;
  reasons?: string[];
  error?: string;
}

async function loadUserAiCredentials(userId: string): Promise<TextGenerationCredentials> {
  const db = getDb();
  const creds: TextGenerationCredentials = {};

  try {
    const rows = await db
      .select({
        provider: userAiCredentials.provider,
        encryptedApiKey: userAiCredentials.encryptedApiKey,
        encryptionKeyVersion: userAiCredentials.encryptionKeyVersion,
        accountId: userAiCredentials.accountId,
        isValid: userAiCredentials.isValid,
      })
      .from(userAiCredentials)
      .where(eq(userAiCredentials.userId, userId));

    for (const row of rows) {
      if (!row.isValid) continue;
      try {
        const key = decryptSecret(row.encryptedApiKey, row.encryptionKeyVersion);
        if (row.provider === 'gemini') creds.geminiApiKey = key;
        if (row.provider === 'groq') creds.groqApiKey = key;
        if (row.provider === 'cloudflare') {
          creds.cloudflareApiToken = key;
          if (row.accountId) creds.cloudflareAccountId = row.accountId;
        }
      } catch {
        // Ignore unreadable/stale key version and fall back to env keys
      }
    }
  } catch {
    // Table query failure falls back cleanly to shared env keys
  }

  return creds;
}

/**
 * Core draft generation worker:
 * - Supports CUSTOM topics (no URL required + rich author notes) and TRENDING topics
 * - Resolves RANDOM post format without repeating the user's previous format
 * - Decrypts BYOK AI credentials (Gemini -> Groq -> Cloudflare fallback)
 * - Generates content- & topic-aware visual in HYBRID / AI_IMAGE mode and stores in post_media
 * - Preserves user-uploaded mediaId when CUSTOM_UPLOAD is selected
 * - Respects per-job approvalModeOverride or global prefs.approvalMode
 */
export async function runDraftGenerationJob(
  jobId: string,
  customTopicOverride?: CustomTopicPayload,
): Promise<DraftWorkerResult> {
  const db = getDb();
  const [claimed] = await db
    .update(postJobs)
    .set({ status: 'GENERATING', updatedAt: new Date() })
    .where(and(eq(postJobs.id, jobId), eq(postJobs.status, 'SCHEDULED')))
    .returning();

  if (!claimed) {
    return { ok: true, skipped: true };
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
    return { ok: false, error: 'User or preferences missing.' };
  }

  const effectiveApprovalMode = claimed.approvalModeOverride ?? prefs.approvalMode ?? 'MANUAL';
  const isManualMode = effectiveApprovalMode === 'MANUAL';

  if (!isManualMode && conn && (conn.status === 'EXPIRED' || conn.status === 'REVOKED')) {
    await db
      .update(postJobs)
      .set({ status: 'PAUSED_AUTH_EXPIRED', lastError: 'Reconnect LinkedIn to resume.', updatedAt: new Date() })
      .where(eq(postJobs.id, claimed.id));
    return { ok: false, status: 'PAUSED_AUTH_EXPIRED' };
  }

  // Enforce daily rate cap early for AUTO jobs before burning AI quota
  const dayStartUtc = new Date();
  dayStartUtc.setUTCHours(0, 0, 0, 0);
  const todaysJobs = await db
    .select({ id: postJobs.id })
    .from(postJobs)
    .where(
      and(
        eq(postJobs.userId, claimed.userId),
        inArray(postJobs.status, ['APPROVED', 'PUBLISHING', 'PUBLISHED']),
        gt(postJobs.updatedAt, dayStartUtc),
      ),
    );
  const postsTodayCount = todaysJobs.length;
  const dailyCap = prefs.dailyPostCap ?? 1;

  if (!isManualMode && postsTodayCount >= dailyCap && claimed.topicKind !== 'CUSTOM') {
    const reason = `Daily post cap reached (${postsTodayCount}/${dailyCap}).`;
    await db
      .update(postJobs)
      .set({
        status: 'SKIPPED',
        qualityIssues: [reason],
        lastError: reason,
        updatedAt: new Date(),
      })
      .where(eq(postJobs.id, claimed.id));
    return { ok: true, status: 'SKIPPED', reasons: [reason] };
  }

  // Fetch recent format + recently used topics for deduplication & format rotation
  const recentJobs = await db
    .select({
      topicId: postJobs.topicId,
      postFormatUsed: postJobs.postFormatUsed,
      sourceUrl: postJobs.sourceUrlSnapshot,
    })
    .from(postJobs)
    .where(
      and(
        eq(postJobs.userId, claimed.userId),
        gt(postJobs.createdAt, new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)),
      ),
    )
    .orderBy(desc(postJobs.createdAt))
    .limit(40);

  const excludedIds = new Set(recentJobs.map((r) => r.topicId).filter(Boolean));
  const previousFormat = recentJobs.find((r) => r.postFormatUsed && r.postFormatUsed !== 'RANDOM')?.postFormatUsed ?? null;

  const userNiches = (prefs.niches ?? ['nextjs', 'react', 'ai-ml', 'web-dev']).map((n) => n.toLowerCase());
  const targetNiches =
    claimed.nicheTagsSnapshot?.length
      ? claimed.nicheTagsSnapshot.map((n) => n.toLowerCase())
      : userNiches;
  const targetNicheSet = new Set(targetNiches);

  const isCustomTopic =
    claimed.topicKind === 'CUSTOM' || Boolean(customTopicOverride && !customTopicOverride.url?.startsWith('http'));
  const resolvedKind: 'TRENDING' | 'CUSTOM' =
    claimed.topicKind === 'CUSTOM' ? 'CUSTOM' : isCustomTopic ? 'CUSTOM' : 'TRENDING';

  let topicTitle = '';
  let topicSummary = '';
  let topicUrl: string | null = null;
  let customNotes: string | null = claimed.customNotes ?? null;
  let sourceNames: string[] = claimed.sourceNamesSnapshot ?? [];
  let topicNicheTags: string[] = claimed.nicheTagsSnapshot ?? [];
  let selectedTopicId: string | null = claimed.topicId ?? null;

  if (resolvedKind === 'CUSTOM') {
    const title = (customTopicOverride?.title ?? claimed.sourceTitleSnapshot ?? '').trim();
    if (!title) {
      const reason = 'Custom topic title is missing.';
      await db
        .update(postJobs)
        .set({ status: 'SKIPPED', qualityIssues: [reason], lastError: reason, updatedAt: new Date() })
        .where(eq(postJobs.id, claimed.id));
      return { ok: false, status: 'SKIPPED', reasons: [reason] };
    }
    topicTitle = title;
    topicSummary = (customTopicOverride?.summary ?? '').trim();
    customNotes = (customTopicOverride?.notes ?? claimed.customNotes ?? '').trim() || null;
    const rawUrl = (customTopicOverride?.url ?? claimed.sourceUrlSnapshot ?? '').trim();
    topicUrl = rawUrl ? canonicalizeUrl(rawUrl) : null;
    sourceNames = rawUrl ? ['Custom Link'] : ['Custom Topic'];

    const explicitCategories = customTopicOverride?.categories ?? claimed.nicheTagsSnapshot ?? [];
    const inferred = inferNicheTags(topicTitle, `${topicSummary} ${customNotes ?? ''}`);
    topicNicheTags = explicitCategories.length > 0
      ? explicitCategories.map((c) => c.toLowerCase())
      : inferred;
    selectedTopicId = null;
  } else if (customTopicOverride?.url) {
    // Explicit trending item picked from /trends
    const canonicalUrl = canonicalizeUrl(customTopicOverride.url);
    const inferredTags = inferNicheTags(
      customTopicOverride.title,
      customTopicOverride.summary ?? '',
    );
    const tags = inferredTags.length > 0 ? inferredTags : targetNiches.slice(0, 1);

    const [upserted] = await db
      .insert(trendTopics)
      .values({
        canonicalUrl,
        title: customTopicOverride.title,
        summary: customTopicOverride.summary ?? '',
        sources: [{ name: 'Selected Topic', url: canonicalUrl, rawScore: 100 }],
        nicheTags: tags,
        score: 100,
        sourceCount: 1,
        publishedAt: new Date(),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      })
      .onConflictDoUpdate({
        target: trendTopics.canonicalUrl,
        set: {
          title: customTopicOverride.title,
          summary: customTopicOverride.summary ?? '',
          fetchedAt: new Date(),
        },
      })
      .returning();

    if (upserted) {
      selectedTopicId = upserted.id;
      topicTitle = upserted.title;
      topicSummary = upserted.summary;
      topicUrl = upserted.canonicalUrl;
      sourceNames = upserted.sources.map((s) => s.name);
      topicNicheTags = upserted.nicheTags;
    }
  } else if (claimed.sourceUrlSnapshot && claimed.sourceTitleSnapshot) {
    // Snapshot stored directly on job (e.g. chosen from /trends without DB row)
    topicTitle = claimed.sourceTitleSnapshot;
    topicSummary = claimed.customNotes ?? '';
    topicUrl = canonicalizeUrl(claimed.sourceUrlSnapshot);
    sourceNames = sourceNames.length ? sourceNames : ['Selected Trend'];
    topicNicheTags = topicNicheTags.length
      ? topicNicheTags
      : inferNicheTags(topicTitle, topicSummary);
  } else {
    // Priority: explicit topicId or top fresh non-repeat trend matching targetNiches
    let selectedTopic: typeof trendTopics.$inferSelect | undefined;
    if (claimed.topicId) {
      const [explicit] = await db
        .select()
        .from(trendTopics)
        .where(eq(trendTopics.id, claimed.topicId))
        .limit(1);
      selectedTopic = explicit;
    }

    if (!selectedTopic) {
      let candidates = await db
        .select()
        .from(trendTopics)
        .where(gt(trendTopics.expiresAt, new Date()))
        .orderBy(desc(trendTopics.score))
        .limit(50);

      if (candidates.length === 0) {
        const liveTopics = await aggregateTrendingTopics({
          niche: targetNiches.length === 1 ? targetNiches[0] : undefined,
        }).catch(() => []);
        for (const topic of liveTopics.slice(0, 35)) {
          await db
            .insert(trendTopics)
            .values({
              canonicalUrl: topic.canonicalUrl,
              title: topic.title,
              summary: topic.summary,
              sources: topic.sources,
              nicheTags: topic.nicheTags,
              score: topic.score,
              sourceCount: topic.sourceCount,
              publishedAt: topic.publishedAt,
              expiresAt: topic.expiresAt,
            })
            .onConflictDoNothing();
        }
        candidates = await db
          .select()
          .from(trendTopics)
          .where(gt(trendTopics.expiresAt, new Date()))
          .orderBy(desc(trendTopics.score))
          .limit(50);
      }

      selectedTopic = candidates.find(
        (c) => !excludedIds.has(c.id) && c.nicheTags.some((t) => targetNicheSet.has(t.toLowerCase())),
      );
      if (!selectedTopic && isManualMode) {
        selectedTopic = candidates.find((c) => !excludedIds.has(c.id)) ?? candidates[0];
      }
    }

    if (!selectedTopic) {
      const reason = 'No fresh non-repeat topic matched the selected categories.';
      await db
        .update(postJobs)
        .set({ status: 'SKIPPED', qualityIssues: [reason], lastError: reason, updatedAt: new Date() })
        .where(eq(postJobs.id, claimed.id));
      return { ok: true, status: 'SKIPPED', reasons: [reason] };
    }

    selectedTopicId = selectedTopic.id;
    topicTitle = selectedTopic.title;
    topicSummary = selectedTopic.summary;
    topicUrl = selectedTopic.canonicalUrl;
    sourceNames = selectedTopic.sources.map((s) => s.name);
    topicNicheTags = selectedTopic.nicheTags;
  }

  const requestedFormat = (claimed.postFormatRequested ?? prefs.defaultPostFormat ?? 'RANDOM') as PostFormat;
  const concreteFormat = resolvePostFormat(requestedFormat, previousFormat);

  const requestedImageMode: ImageMode = claimed.mediaId
    ? 'CUSTOM_UPLOAD'
    : ((claimed.requestedImageMode ?? prefs.imageMode ?? 'AI_IMAGE') as ImageMode);

  const isRepeatTopic = Boolean(
    resolvedKind === 'TRENDING' && claimed.topicId && selectedTopicId && excludedIds.has(selectedTopicId),
  );

  try {
    const byokCreds = await loadUserAiCredentials(claimed.userId);
    const { draft, providerUsed, qualityIssues } = await generatePostDraft({
      topicKind: resolvedKind,
      topicTitle,
      topicSummary,
      topicUrl,
      customNotes,
      sourceNames,
      nicheTags: topicNicheTags,
      tone: prefs.tone,
      postFormat: concreteFormat,
      customInstructions: prefs.customInstructions,
      bannedPhrases: prefs.bannedPhrases,
      credentials: byokCreds,
    });

    const formatted = formatLinkedInPost({
      hook: draft.hook,
      body: draft.body,
      cta: draft.cta,
      hashtags: draft.hashtags,
      sourceUrl: topicUrl ?? undefined,
      includeSourceLink: Boolean(topicUrl && (prefs.includeSourceLink ?? true)),
    });

    const gate = evaluatePublishGate({
      content: formatted.plainText,
      schemaValid: true,
      containsUnverifiedClaim: draft.safetyCheck.containsUnverifiedClaim,
      topicKind: resolvedKind,
      sourceUrl: topicUrl,
      topicNiches: topicNicheTags.length > 0 ? topicNicheTags : userNiches,
      userNiches,
      isRepeatTopic,
      postsTodayCount,
      dailyPostCap: resolvedKind === 'CUSTOM' ? Math.max(dailyCap, postsTodayCount + 1) : dailyCap,
      bannedPhrases: prefs.bannedPhrases,
    });

    // Generate topic- & content-aware visual when HYBRID or AI_IMAGE is selected (unless user uploaded their own image)
    let mediaId: string | null = claimed.mediaId ?? null;
    let resolvedImageModeUsed: ImageMode = requestedImageMode;

    if (!mediaId && (requestedImageMode === 'HYBRID' || requestedImageMode === 'AI_IMAGE')) {
      try {
        const visual = await generatePostVisual({
          mode: requestedImageMode,
          category: topicNicheTags[0] ?? 'tech',
          headline: draft.cardHeadline,
          subtext: draft.cardSubtext,
          sourceLabel: sourceNames[0] ?? (resolvedKind === 'CUSTOM' ? 'Original Post' : 'LinkPulse'),
          topicTitle,
          postContent: formatted.plainText,
          postFormat: concreteFormat,
          imagePrompt: draft.imagePrompt,
          theme: prefs.brandTheme,
          cloudflareAccountId: byokCreds.cloudflareAccountId,
          cloudflareApiToken: byokCreds.cloudflareApiToken,
        });

        if (visual) {
          if (visual.source === 'satori-card') {
            // Fell back to Satori card cleanly — no need to bloat DB with pure card bytes
            resolvedImageModeUsed = 'CARD';
          } else {
            const stored = await savePostMedia({
              userId: claimed.userId,
              kind: 'AI_GENERATED',
              bytes: visual.bytes,
              originalFilename: `ai-${claimed.id}.${visual.contentType === 'image/jpeg' ? 'jpg' : 'png'}`,
            });
            mediaId = stored.id;
          }
        }
      } catch {
        resolvedImageModeUsed = 'CARD';
      }
    }

    const nextStatus = isManualMode
      ? 'AWAITING_APPROVAL'
      : gate.passed
        ? 'APPROVED'
        : 'SKIPPED';

    const recordedIssues = isManualMode ? qualityIssues : gate.reasons;

    await db
      .update(postJobs)
      .set({
        topicId: selectedTopicId,
        topicKind: resolvedKind,
        mediaId,
        postFormatRequested: requestedFormat,
        postFormatUsed: concreteFormat,
        status: nextStatus,
        content: formatted.plainText,
        altText: draft.altText,
        cardHeadline: draft.cardHeadline,
        cardSubtext: draft.cardSubtext,
        imagePrompt: draft.imagePrompt,
        imageUrl: null,
        imageStorageKey: null,
        imageExpiresAt: null,
        publishModeSnapshot: isManualMode ? 'MANUAL' : 'AUTO',
        sourceTitleSnapshot: topicTitle,
        sourceUrlSnapshot: topicUrl,
        sourceNamesSnapshot: sourceNames,
        nicheTagsSnapshot: topicNicheTags,
        aiProviderUsed: providerUsed,
        imageModeUsed: resolvedImageModeUsed,
        brandThemeSnapshot: prefs.brandTheme,
        qualityIssues: recordedIssues,
        lastError: nextStatus === 'SKIPPED' ? gate.reasons.join(' | ') : null,
        approvedAt: nextStatus === 'APPROVED' ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(postJobs.id, claimed.id));

    if (nextStatus === 'APPROVED') {
      await enqueueInternalJob({
        path: '/api/internal/post-publish',
        body: { jobId: claimed.id },
        notBeforeUnix: Math.floor(claimed.scheduledForUtc.getTime() / 1000),
        deduplicationId: `publish-${claimed.id}`,
      });
    } else if (nextStatus === 'AWAITING_APPROVAL') {
      await createNotification({
        userId: claimed.userId,
        kind: 'APPROVAL_NEEDED',
        title: `Draft ready (${POST_FORMAT_META[concreteFormat].shortLabel}): ${draft.cardHeadline}`,
        message: 'Review, edit, swap/regenerate image, or publish from Approval Queue.',
        href: '/queue',
      });
    } else {
      await createNotification({
        userId: claimed.userId,
        kind: 'ERROR',
        title: `Auto-gate skipped: ${draft.cardHeadline}`,
        message: gate.reasons.join(' · '),
        href: '/history',
      });
    }

    return {
      ok: true,
      jobId: claimed.id,
      status: nextStatus,
      gatePassed: gate.passed,
      postFormatUsed: concreteFormat,
      providerUsed,
      imageModeUsed: resolvedImageModeUsed,
      reasons: recordedIssues,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db
      .update(postJobs)
      .set({
        status: 'SKIPPED',
        attempts: claimed.attempts + 1,
        qualityIssues: [message],
        lastError: message,
        updatedAt: new Date(),
      })
      .where(eq(postJobs.id, claimed.id));
    await createNotification({
      userId: claimed.userId,
      kind: 'ERROR',
      title: 'Draft generation failed (skipped safely)',
      message,
      href: '/history',
    });
    return { ok: false, status: 'SKIPPED', error: message };
  }
}

// Keep unused imports check clean if needed
void isNotNull;

import { NextResponse } from 'next/server';
import { and, desc, eq, gt, inArray, isNotNull } from 'drizzle-orm';
import { z } from 'zod';
import {
  getDb,
  linkedinConnections,
  postJobs,
  trendTopics,
  userPreferences,
  users,
} from '@/db';
import { enqueueInternalJob, verifyQStashRequest } from '@/lib/qstash';
import { generatePostDraft } from '@/lib/ai/text';
import { formatLinkedInPost } from '@/lib/linkedin/commentary';
import { evaluatePublishGate } from '@/lib/gate';
import { createNotification } from '@/lib/notifications';
import { aggregateTrendingTopics } from '@/lib/trends';
import { canonicalizeUrl, isSafePublicUrl } from '@/lib/trends/sources';
import { inferNicheTags } from '@/lib/trends/scorer';

const bodySchema = z.object({
  jobId: z.string().uuid(),
  customTopic: z
    .object({
      title: z.string().min(4).max(200),
      summary: z.string().max(600).default(''),
      url: z.string().url().refine(isSafePublicUrl, 'URL must be a safe public HTTP(S) address.'),
    })
    .optional(),
});

/**
 * Draft worker:
 * - Supports explicit customTopic (from /trends), explicit topicId, or top non-repeat trend
 * - Falls back to live aggregateTrendingTopics() if trend_topics DB table is empty
 * - Respects prefs.approvalMode:
 *   - MANUAL -> saves AWAITING_APPROVAL for review in /queue
 *   - AUTO   -> fail-closed deterministic gate (all pass -> APPROVED + enqueue publish, else SKIPPED)
 */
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

  const isManualMode = prefs.approvalMode === 'MANUAL';

  // Enforce daily rate cap early for AUTO jobs before burning Gemini quota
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

  if (!isManualMode && postsTodayCount >= dailyCap) {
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
    return NextResponse.json({ ok: true, status: 'SKIPPED', reasons: [reason] });
  }

  // Collect topics already used by this user in the last 30 days
  const recentPosted = await db
    .select({ topicId: postJobs.topicId, sourceUrl: postJobs.sourceUrlSnapshot })
    .from(postJobs)
    .where(
      and(
        eq(postJobs.userId, claimed.userId),
        isNotNull(postJobs.topicId),
        gt(postJobs.createdAt, new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)),
      ),
    );
  const excludedIds = new Set(recentPosted.map((r) => r.topicId).filter(Boolean));
  const userNiches = prefs.niches.map((n) => n.toLowerCase());
  const userNicheSet = new Set(userNiches);

  let selectedTopic: typeof trendTopics.$inferSelect | undefined;
  let isCustomTopic = false;

  // Priority 1: explicit customTopic passed from /trends
  if (parsed.data.customTopic) {
    isCustomTopic = true;
    const canonicalUrl = canonicalizeUrl(parsed.data.customTopic.url);
    const inferredTags = inferNicheTags(
      parsed.data.customTopic.title,
      parsed.data.customTopic.summary,
    );
    const tags = inferredTags.length > 0 ? inferredTags : userNiches.slice(0, 1);

    const [upserted] = await db
      .insert(trendTopics)
      .values({
        canonicalUrl,
        title: parsed.data.customTopic.title,
        summary: parsed.data.customTopic.summary,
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
          title: parsed.data.customTopic.title,
          summary: parsed.data.customTopic.summary,
          fetchedAt: new Date(),
        },
      })
      .returning();

    selectedTopic = upserted;
  }

  // Priority 2: explicit topicId saved on job
  if (!selectedTopic && claimed.topicId) {
    const [explicit] = await db
      .select()
      .from(trendTopics)
      .where(eq(trendTopics.id, claimed.topicId))
      .limit(1);
    selectedTopic = explicit;
  }

  // Priority 3: top fresh non-repeat trend matching user niches
  if (!selectedTopic) {
    let candidates = await db
      .select()
      .from(trendTopics)
      .where(gt(trendTopics.expiresAt, new Date()))
      .orderBy(desc(trendTopics.score))
      .limit(40);

    // Fallback: populate live trends on first run before cron has fired
    if (candidates.length === 0) {
      const liveTopics = await aggregateTrendingTopics().catch(() => []);
      for (const topic of liveTopics.slice(0, 25)) {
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
        .limit(40);
    }

    selectedTopic = candidates.find(
      (c) => !excludedIds.has(c.id) && c.nicheTags.some((t) => userNicheSet.has(t.toLowerCase())),
    );
    // If no exact niche match in manual mode, pick top non-repeat trend
    if (!selectedTopic && isManualMode) {
      selectedTopic = candidates.find((c) => !excludedIds.has(c.id)) ?? candidates[0];
    }
  }

  if (!selectedTopic) {
    const reason = 'No fresh non-repeat HN/GitHub topic matched user niches.';
    await db
      .update(postJobs)
      .set({ status: 'SKIPPED', qualityIssues: [reason], lastError: reason, updatedAt: new Date() })
      .where(eq(postJobs.id, claimed.id));
    return NextResponse.json({ ok: true, status: 'SKIPPED', reasons: [reason] });
  }

  const sourceNames = selectedTopic.sources.map((s) => s.name);
  const isRepeatTopic = Boolean(!isCustomTopic && claimed.topicId && excludedIds.has(selectedTopic.id));

  try {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY is not configured.');
    }

    const { draft, qualityIssues } = await generatePostDraft({
      topicTitle: selectedTopic.title,
      topicSummary: selectedTopic.summary,
      topicUrl: selectedTopic.canonicalUrl,
      sourceNames,
      nicheTags: selectedTopic.nicheTags,
      tone: prefs.tone,
      customInstructions: prefs.customInstructions,
      bannedPhrases: prefs.bannedPhrases,
      credentials: { geminiApiKey: process.env.GEMINI_API_KEY },
    });

    const formatted = formatLinkedInPost({
      hook: draft.hook,
      body: draft.body,
      cta: draft.cta,
      hashtags: draft.hashtags,
      sourceUrl: selectedTopic.canonicalUrl,
      includeSourceLink: prefs.includeSourceLink ?? true,
    });

    const gate = evaluatePublishGate({
      content: formatted.plainText,
      schemaValid: true,
      containsUnverifiedClaim: draft.safetyCheck.containsUnverifiedClaim,
      sourceUrl: selectedTopic.canonicalUrl,
      topicNiches: isCustomTopic ? userNiches : selectedTopic.nicheTags,
      userNiches,
      isRepeatTopic,
      postsTodayCount,
      dailyPostCap: dailyCap,
      bannedPhrases: prefs.bannedPhrases,
    });

    const nextStatus = isManualMode
      ? 'AWAITING_APPROVAL'
      : gate.passed
        ? 'APPROVED'
        : 'SKIPPED';

    const recordedIssues = isManualMode ? qualityIssues : gate.reasons;

    await db
      .update(postJobs)
      .set({
        topicId: selectedTopic.id,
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
        sourceTitleSnapshot: selectedTopic.title,
        sourceUrlSnapshot: selectedTopic.canonicalUrl,
        sourceNamesSnapshot: sourceNames,
        nicheTagsSnapshot: selectedTopic.nicheTags,
        aiProviderUsed: 'gemini',
        imageModeUsed: prefs.imageMode ?? 'CARD',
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
        title: `Draft ready: ${draft.cardHeadline}`,
        message: 'Review, edit, approve, or publish from Approval Queue.',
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

    return NextResponse.json({
      ok: true,
      jobId: claimed.id,
      status: nextStatus,
      gatePassed: gate.passed,
      reasons: recordedIssues,
    });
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
    return NextResponse.json({ ok: false, status: 'SKIPPED', error: message }, { status: 500 });
  }
}

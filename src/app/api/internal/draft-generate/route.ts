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

const bodySchema = z.object({
  jobId: z.string().uuid(),
});

/**
 * Lean v1 draft worker:
 * - Single AI provider: Gemini Flash (gemini-2.0-flash)
 * - Zero stored PNGs (Satori renders in memory inside post-publish & card-preview)
 * - Fail-closed deterministic gate: pass ALL checks -> APPROVED, any fail -> SKIPPED + reason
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

  // Enforce daily rate cap early before burning Gemini quota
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
  const dailyCap = 1;

  if (postsTodayCount >= dailyCap) {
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
  if (claimed.topicId) {
    const [explicit] = await db
      .select()
      .from(trendTopics)
      .where(eq(trendTopics.id, claimed.topicId))
      .limit(1);
    selectedTopic = explicit;
  }

  if (!selectedTopic) {
    const candidates = await db
      .select()
      .from(trendTopics)
      .where(gt(trendTopics.expiresAt, new Date()))
      .orderBy(desc(trendTopics.score))
      .limit(40);

    selectedTopic = candidates.find(
      (c) => !excludedIds.has(c.id) && c.nicheTags.some((t) => userNicheSet.has(t.toLowerCase())),
    );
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
  const isRepeatTopic = Boolean(claimed.topicId && excludedIds.has(selectedTopic.id));

  try {
    // Lean v1: strictly Gemini Flash (single provider)
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY is not configured.');
    }

    const { draft } = await generatePostDraft({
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

    // Always include canonical source URL for deterministic grounding
    const formatted = formatLinkedInPost({
      hook: draft.hook,
      body: draft.body,
      cta: draft.cta,
      hashtags: draft.hashtags,
      sourceUrl: selectedTopic.canonicalUrl,
      includeSourceLink: true,
    });

    const gate = evaluatePublishGate({
      content: formatted.plainText,
      schemaValid: true,
      containsUnverifiedClaim: draft.safetyCheck.containsUnverifiedClaim,
      sourceUrl: selectedTopic.canonicalUrl,
      topicNiches: selectedTopic.nicheTags,
      userNiches,
      isRepeatTopic,
      postsTodayCount,
      dailyPostCap: dailyCap,
      bannedPhrases: prefs.bannedPhrases,
    });

    // Fail-closed: AUTO approves ONLY if all 6 deterministic checks pass; else SKIPPED
    const nextStatus = gate.passed ? 'APPROVED' : 'SKIPPED';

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
        publishModeSnapshot: 'AUTO',
        sourceTitleSnapshot: selectedTopic.title,
        sourceUrlSnapshot: selectedTopic.canonicalUrl,
        sourceNamesSnapshot: sourceNames,
        nicheTagsSnapshot: selectedTopic.nicheTags,
        aiProviderUsed: 'gemini',
        imageModeUsed: 'CARD',
        brandThemeSnapshot: prefs.brandTheme,
        qualityIssues: gate.reasons,
        lastError: gate.passed ? null : gate.reasons.join(' | '),
        approvedAt: gate.passed ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(postJobs.id, claimed.id));

    if (gate.passed) {
      await enqueueInternalJob({
        path: '/api/internal/post-publish',
        body: { jobId: claimed.id },
        notBeforeUnix: Math.floor(claimed.scheduledForUtc.getTime() / 1000),
        deduplicationId: `publish-${claimed.id}`,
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
      reasons: gate.reasons,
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

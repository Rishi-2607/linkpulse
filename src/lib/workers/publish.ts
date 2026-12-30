import { and, eq } from 'drizzle-orm';
import {
  getDb,
  linkedinConnections,
  postJobs,
  userPreferences,
  users,
} from '@/db';
import { decryptSecret } from '@/lib/crypto';
import { isDryRun } from '@/lib/env';
import { renderBrandCardPng } from '@/lib/ai/card';
import { loadPostMediaBytes } from '@/lib/media';
import { LinkedInApiError, publishLinkedInPost } from '@/lib/linkedin/client';
import { escapeLinkedInLittleText } from '@/lib/linkedin/commentary';
import { sendPublishAlertEmail } from '@/lib/email';
import { createNotification } from '@/lib/notifications';

export interface PublishWorkerResult {
  ok: boolean;
  httpStatus?: number;
  skipped?: boolean;
  reason?: string;
  status?: string;
  postUrn?: string;
  dryRun?: boolean;
  retryable?: boolean;
  renderedCardBytes?: number;
  error?: string;
}

/**
 * Publish worker:
 * - Atomic idempotency claim (APPROVED -> PUBLISHING) prevents double-posting
 * - Respects imageModeUsed cleanly:
 *   - TEXT_ONLY     -> attaches zero image bytes
 *   - CUSTOM_UPLOAD -> uploads user's stored post_media bytes
 *   - HYBRID / AI_IMAGE -> uploads generated post_media bytes (or falls back to in-memory Satori card)
 *   - CARD          -> renders crisp 1200x627 Satori PNG in memory
 * - Respects LINKEDIN_DRY_RUN=true safely
 */
export async function runPublishJob(jobId: string): Promise<PublishWorkerResult> {
  const db = getDb();

  const [claimed] = await db
    .update(postJobs)
    .set({ status: 'PUBLISHING', updatedAt: new Date() })
    .where(and(eq(postJobs.id, jobId), eq(postJobs.status, 'APPROVED')))
    .returning();

  if (!claimed) {
    return { ok: true, skipped: true, reason: 'already_claimed_or_not_approved' };
  }

  const [user] = await db.select().from(users).where(eq(users.id, claimed.userId)).limit(1);
  const [conn] = await db
    .select()
    .from(linkedinConnections)
    .where(eq(linkedinConnections.userId, claimed.userId))
    .limit(1);
  const [prefs] = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, claimed.userId))
    .limit(1);

  if (!user || user.status !== 'ACTIVE') {
    await db
      .update(postJobs)
      .set({
        status: 'PAUSED_AUTH_EXPIRED',
        lastError: 'User is inactive.',
        updatedAt: new Date(),
      })
      .where(eq(postJobs.id, claimed.id));
    return { ok: false, status: 'PAUSED_AUTH_EXPIRED' };
  }

  if (!isDryRun() && (!conn || conn.status === 'EXPIRED' || conn.status === 'REVOKED')) {
    await db
      .update(postJobs)
      .set({
        status: 'PAUSED_AUTH_EXPIRED',
        lastError: 'LinkedIn connection expired or revoked.',
        updatedAt: new Date(),
      })
      .where(eq(postJobs.id, claimed.id));
    return { ok: false, status: 'PAUSED_AUTH_EXPIRED' };
  }

  if (!claimed.content) {
    await db
      .update(postJobs)
      .set({ status: 'FAILED_PERMANENT', lastError: 'Job has no content.', updatedAt: new Date() })
      .where(eq(postJobs.id, claimed.id));
    return { ok: false, status: 'FAILED_PERMANENT' };
  }

  const effectiveImageMode = claimed.imageModeUsed ?? claimed.requestedImageMode ?? prefs?.imageMode ?? 'CARD';
  let imageBytes: Uint8Array | undefined;
  let imageContentType: 'image/png' | 'image/jpeg' | undefined;

  if (effectiveImageMode !== 'TEXT_ONLY') {
    if (claimed.mediaId) {
      const stored = await loadPostMediaBytes({
        mediaId: claimed.mediaId,
        userId: claimed.userId,
      });
      if (stored) {
        imageBytes = stored.bytes;
        imageContentType = stored.contentType;
      }
    }

    if (!imageBytes && claimed.cardHeadline) {
      try {
        const theme = claimed.brandThemeSnapshot ?? prefs?.brandTheme ?? {
          background: '#0F172A',
          surface: '#1E293B',
          accent: '#38BDF8',
          textPrimary: '#FFFFFF',
          textMuted: '#CBD5E1',
          handle: '@linkpulse',
        };
        imageBytes = await renderBrandCardPng({
          category: claimed.nicheTagsSnapshot[0] ?? 'Tech',
          headline: claimed.cardHeadline,
          subtext: claimed.cardSubtext ?? 'Generated with LinkPulse',
          sourceLabel: claimed.sourceNamesSnapshot[0] ?? 'LinkPulse',
          theme,
        });
        imageContentType = 'image/png';
      } catch (err) {
        if (!isDryRun()) {
          const message = `In-memory Satori render failed: ${err instanceof Error ? err.message : String(err)}`;
          await db
            .update(postJobs)
            .set({ status: 'FAILED_PERMANENT', lastError: message, updatedAt: new Date() })
            .where(eq(postJobs.id, claimed.id));
          return { ok: false, status: 'FAILED_PERMANENT', error: message };
        }
      }
    }
  }

  try {
    const accessToken = conn
      ? decryptSecret(conn.encryptedAccessToken, conn.encryptionKeyVersion)
      : 'dry-run-token';
    const authorUrn = conn?.memberUrn ?? 'urn:li:person:dry-run';

    const result = await publishLinkedInPost({
      accessToken,
      authorUrn,
      commentary: escapeLinkedInLittleText(claimed.content),
      visibility: prefs?.visibility === 'PUBLIC' ? 'PUBLIC' : 'CONNECTIONS',
      imageBytes,
      imageContentType,
      altText: claimed.altText ?? undefined,
    });

    await db
      .update(postJobs)
      .set({
        status: 'PUBLISHED',
        linkedinPostUrn: result.postUrn,
        isDryRun: result.dryRun,
        publishedAt: new Date(),
        lastError: null,
        updatedAt: new Date(),
      })
      .where(eq(postJobs.id, claimed.id));

    await createNotification({
      userId: claimed.userId,
      kind: 'PUBLISHED',
      title: result.dryRun ? 'Dry-run post recorded' : 'Post published to LinkedIn',
      message: claimed.cardHeadline ?? claimed.sourceTitleSnapshot ?? 'Your LinkedIn post completed.',
      href: '/history',
    });

    return {
      ok: true,
      postUrn: result.postUrn,
      dryRun: result.dryRun,
      renderedCardBytes: imageBytes?.byteLength ?? 0,
    };
  } catch (err) {
    if (err instanceof LinkedInApiError) {
      if (err.kind === 'AUTH_EXPIRED' && conn) {
        await db
          .update(linkedinConnections)
          .set({ status: 'REVOKED', lastError: err.message, updatedAt: new Date() })
          .where(eq(linkedinConnections.id, conn.id));
        await db
          .update(postJobs)
          .set({ status: 'PAUSED_AUTH_EXPIRED', lastError: err.message, updatedAt: new Date() })
          .where(eq(postJobs.id, claimed.id));
        await sendPublishAlertEmail({ to: user.email, jobId: claimed.id, reason: err.message });
        return { ok: false, status: 'PAUSED_AUTH_EXPIRED' };
      }

      if (err.kind === 'RATE_LIMITED') {
        await db
          .update(postJobs)
          .set({
            status: 'APPROVED',
            attempts: claimed.attempts + 1,
            nextRetryAt: new Date(Date.now() + (err.retryAfterSeconds ?? 900) * 1000),
            lastError: err.message,
            updatedAt: new Date(),
          })
          .where(eq(postJobs.id, claimed.id));
        return { ok: false, httpStatus: 429, retryable: true };
      }

      if (err.kind === 'AMBIGUOUS_TIMEOUT') {
        await db
          .update(postJobs)
          .set({ status: 'AMBIGUOUS_TIMEOUT', lastError: err.message, updatedAt: new Date() })
          .where(eq(postJobs.id, claimed.id));
        await sendPublishAlertEmail({
          to: user.email,
          jobId: claimed.id,
          reason:
            'LinkedIn request timed out after dispatch. Verify on LinkedIn before retrying to avoid duplicate posts.',
        });
        return { ok: false, status: 'AMBIGUOUS_TIMEOUT' };
      }
    }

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
    await sendPublishAlertEmail({ to: user.email, jobId: claimed.id, reason: message });
    return { ok: false, status: 'FAILED_PERMANENT', error: message };
  }
}

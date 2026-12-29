import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  getDb,
  linkedinConnections,
  postJobs,
  userPreferences,
  users,
} from '@/db';
import { decryptSecret } from '@/lib/crypto';
import { verifyQStashRequest } from '@/lib/qstash';
import { LinkedInApiError, publishLinkedInPost } from '@/lib/linkedin/client';
import { escapeLinkedInLittleText } from '@/lib/linkedin/commentary';
import { createSupabaseStorageAdapter } from '@/lib/storage';
import {
  isGlobalLinkedInBackedOff,
  setGlobalLinkedInBackoff,
} from '@/lib/rate-limit';
import { sendPublishAlertEmail } from '@/lib/email';
import { createNotification } from '@/lib/notifications';

const payloadSchema = z.object({ jobId: z.string().uuid() });

export async function POST(request: Request) {
  const rawBody = await request.text();
  const valid = await verifyQStashRequest(request, rawBody);
  if (!valid) {
    return NextResponse.json({ error: 'Invalid QStash signature.' }, { status: 401 });
  }

  const parsed = payloadSchema.safeParse(JSON.parse(rawBody || '{}'));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid payload.' }, { status: 400 });
  }

  if (await isGlobalLinkedInBackedOff()) {
    return NextResponse.json(
      { ok: false, deferred: true, reason: 'global_linkedin_backoff' },
      { status: 503 },
    );
  }

  const db = getDb();

  // Atomic idempotency claim: only ONE worker can transition APPROVED -> PUBLISHING
  const [claimed] = await db
    .update(postJobs)
    .set({ status: 'PUBLISHING', updatedAt: new Date() })
    .where(and(eq(postJobs.id, parsed.data.jobId), eq(postJobs.status, 'APPROVED')))
    .returning();

  if (!claimed) {
    return NextResponse.json({ ok: true, skipped: true, reason: 'already_claimed_or_not_approved' });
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

  if (!user || user.status !== 'ACTIVE' || !conn || conn.status === 'EXPIRED' || conn.status === 'REVOKED') {
    await db
      .update(postJobs)
      .set({
        status: 'PAUSED_AUTH_EXPIRED',
        lastError: 'User inactive or LinkedIn connection expired/revoked.',
        updatedAt: new Date(),
      })
      .where(eq(postJobs.id, claimed.id));
    return NextResponse.json({ ok: false, status: 'PAUSED_AUTH_EXPIRED' });
  }

  if (!claimed.content) {
    await db
      .update(postJobs)
      .set({ status: 'FAILED_PERMANENT', lastError: 'Job has no content.', updatedAt: new Date() })
      .where(eq(postJobs.id, claimed.id));
    return NextResponse.json({ ok: false, status: 'FAILED_PERMANENT' });
  }

  const accessToken = decryptSecret(conn.encryptedAccessToken, conn.encryptionKeyVersion);

  let imageBytes: Uint8Array | undefined;
  let imageContentType: 'image/png' | 'image/jpeg' | undefined;
  if (claimed.imageStorageKey) {
    try {
      const storage = createSupabaseStorageAdapter();
      imageBytes = await storage.downloadImage(claimed.imageStorageKey);
      imageContentType = 'image/png';
    } catch (err) {
      if (!prefs?.textOnlyFallback) {
        await db
          .update(postJobs)
          .set({
            status: 'FAILED_PERMANENT',
            lastError: `Image fetch failed: ${err instanceof Error ? err.message : String(err)}`,
            updatedAt: new Date(),
          })
          .where(eq(postJobs.id, claimed.id));
        return NextResponse.json({ ok: false, status: 'FAILED_PERMANENT' });
      }
    }
  }

  try {
    const result = await publishLinkedInPost({
      accessToken,
      authorUrn: conn.memberUrn,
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
      message: claimed.cardHeadline ?? 'Your scheduled tech post has completed.',
      href: '/history',
    });

    return NextResponse.json({ ok: true, postUrn: result.postUrn, dryRun: result.dryRun });
  } catch (err) {
    if (err instanceof LinkedInApiError) {
      if (err.kind === 'AUTH_EXPIRED') {
        await db
          .update(linkedinConnections)
          .set({ status: 'REVOKED', lastError: err.message, updatedAt: new Date() })
          .where(eq(linkedinConnections.id, conn.id));
        await db
          .update(postJobs)
          .set({ status: 'PAUSED_AUTH_EXPIRED', lastError: err.message, updatedAt: new Date() })
          .where(eq(postJobs.id, claimed.id));
        await sendPublishAlertEmail({ to: user.email, jobId: claimed.id, reason: err.message });
        return NextResponse.json({ ok: false, status: 'PAUSED_AUTH_EXPIRED' });
      }

      if (err.kind === 'RATE_LIMITED') {
        await setGlobalLinkedInBackoff(err.retryAfterSeconds ?? 900);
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
        return NextResponse.json({ ok: false, retryable: true }, { status: 429 });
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
            'LinkedIn request timed out after dispatch. Please verify on LinkedIn before retrying to avoid duplicate posts.',
        });
        return NextResponse.json({ ok: false, status: 'AMBIGUOUS_TIMEOUT' });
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
    return NextResponse.json({ ok: false, status: 'FAILED_PERMANENT', error: message });
  }
}

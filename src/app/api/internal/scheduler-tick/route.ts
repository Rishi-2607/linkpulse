import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { getDb, postJobs, schedules } from '@/db';
import { enqueueInternalJob, verifyQStashRequest } from '@/lib/qstash';
import { buildJobIdempotencyKey, computeNextRunAtUtc } from '@/lib/scheduler';

/**
 * Polls enabled schedules every 15 minutes (96 QStash msgs/day).
 * Creates idempotent post_jobs for any schedule entering its lead-time window,
 * advances nextRunAtUtc, and enqueues draft-generate jobs.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  const valid = await verifyQStashRequest(request, rawBody);
  if (!valid) {
    return NextResponse.json({ error: 'Invalid QStash signature.' }, { status: 401 });
  }

  const db = getDb();
  const now = new Date();
  const enabledSchedules = await db
    .select()
    .from(schedules)
    .where(eq(schedules.enabled, true));

  let enqueued = 0;
  let skipped = 0;

  for (const sched of enabledSchedules) {
    const triggerAtMs = sched.nextRunAtUtc.getTime() - sched.leadTimeMinutes * 60 * 1000;
    if (triggerAtMs > now.getTime()) {
      skipped += 1;
      continue;
    }

    const scheduledForUtc = sched.nextRunAtUtc;
    const idempotencyKey = buildJobIdempotencyKey(sched.id, scheduledForUtc);

    const [created] = await db
      .insert(postJobs)
      .values({
        userId: sched.userId,
        scheduleId: sched.id,
        idempotencyKey,
        scheduledForUtc,
        status: 'SCHEDULED',
        topicKind: 'TRENDING',
        nicheTagsSnapshot: sched.nicheFilterOverride ?? [],
        postFormatRequested: sched.postFormatOverride ?? 'RANDOM',
        requestedImageMode: sched.imageModeOverride ?? null,
        approvalModeOverride: sched.approvalModeOverride ?? null,
      })
      .onConflictDoNothing()
      .returning({ id: postJobs.id });

    // Always advance the schedule past the slot we just processed to prevent loops
    const nextRunAtUtc = computeNextRunAtUtc(
      {
        daysOfWeek: sched.daysOfWeek,
        localTime: sched.localTime,
        timezone: sched.timezone,
        jitterSeconds: sched.jitterSeconds,
      },
      new Date(Math.max(now.getTime(), scheduledForUtc.getTime()) + 60_000),
    );

    await db
      .update(schedules)
      .set({ nextRunAtUtc, updatedAt: new Date() })
      .where(eq(schedules.id, sched.id));

    if (created?.id) {
      await enqueueInternalJob({
        path: '/api/internal/draft-generate',
        body: { jobId: created.id },
        deduplicationId: `draft-${created.id}`,
      });
      enqueued += 1;
    }
  }

  return NextResponse.json({ ok: true, scanned: enabledSchedules.length, enqueued, skipped });
}

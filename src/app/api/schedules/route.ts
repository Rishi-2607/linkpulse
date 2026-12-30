import { NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, schedules } from '@/db';
import { getAuthenticatedUserId } from '@/lib/auth-session';
import { deterministicJitterSeconds } from '@/lib/crypto';
import { computeNextRunAtUtc } from '@/lib/scheduler';

import { ALL_POST_FORMATS, IMAGE_MODES } from '@/lib/post-formats';

const createSchema = z.object({
  label: z.string().min(2).max(80).default('Tech Trend Post'),
  daysOfWeek: z.array(z.number().int().min(1).max(7)).min(1).max(7),
  localTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
  timezone: z.string().min(2).max(80),
  leadTimeMinutes: z.number().int().min(15).max(360).default(60),
  nicheFilterOverride: z.array(z.string().min(2).max(32)).max(8).nullable().optional(),
  postFormatOverride: z.enum(ALL_POST_FORMATS).nullable().optional(),
  imageModeOverride: z.enum(IMAGE_MODES).nullable().optional(),
  approvalModeOverride: z.enum(['MANUAL', 'AUTO']).nullable().optional(),
  enabled: z.boolean().default(true),
});

const patchSchema = createSchema.partial().extend({
  id: z.string().uuid(),
});

export async function GET() {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const db = getDb();
  const rows = await db
    .select()
    .from(schedules)
    .where(eq(schedules.userId, userId))
    .orderBy(desc(schedules.createdAt));

  return NextResponse.json({ schedules: rows });
}

export async function POST(request: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const parsed = createSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const jitterSeconds = deterministicJitterSeconds(userId, 240);
  let nextRunAtUtc: Date;
  try {
    nextRunAtUtc = computeNextRunAtUtc({
      daysOfWeek: parsed.data.daysOfWeek,
      localTime: parsed.data.localTime,
      timezone: parsed.data.timezone,
      jitterSeconds,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Invalid schedule.' },
      { status: 400 },
    );
  }

  const db = getDb();
  const [created] = await db
    .insert(schedules)
    .values({
      userId,
      label: parsed.data.label,
      daysOfWeek: parsed.data.daysOfWeek,
      localTime: parsed.data.localTime,
      timezone: parsed.data.timezone,
      leadTimeMinutes: parsed.data.leadTimeMinutes,
      jitterSeconds,
      nicheFilterOverride: parsed.data.nicheFilterOverride ?? null,
      postFormatOverride: parsed.data.postFormatOverride ?? null,
      imageModeOverride: parsed.data.imageModeOverride ?? null,
      approvalModeOverride: parsed.data.approvalModeOverride ?? null,
      enabled: parsed.data.enabled,
      nextRunAtUtc,
    })
    .returning();

  return NextResponse.json({ ok: true, schedule: created }, { status: 201 });
}

export async function PATCH(request: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const parsed = patchSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const db = getDb();
  const [existing] = await db
    .select()
    .from(schedules)
    .where(and(eq(schedules.id, parsed.data.id), eq(schedules.userId, userId)))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: 'Schedule not found.' }, { status: 404 });
  }

  const daysOfWeek = parsed.data.daysOfWeek ?? existing.daysOfWeek;
  const localTime = parsed.data.localTime ?? existing.localTime;
  const timezone = parsed.data.timezone ?? existing.timezone;
  const nextRunAtUtc = computeNextRunAtUtc({
    daysOfWeek,
    localTime,
    timezone,
    jitterSeconds: existing.jitterSeconds,
  });

  const [updated] = await db
    .update(schedules)
    .set({
      label: parsed.data.label ?? existing.label,
      daysOfWeek,
      localTime,
      timezone,
      leadTimeMinutes: parsed.data.leadTimeMinutes ?? existing.leadTimeMinutes,
      nicheFilterOverride:
        parsed.data.nicheFilterOverride !== undefined
          ? parsed.data.nicheFilterOverride
          : existing.nicheFilterOverride,
      postFormatOverride:
        parsed.data.postFormatOverride !== undefined
          ? parsed.data.postFormatOverride
          : existing.postFormatOverride,
      imageModeOverride:
        parsed.data.imageModeOverride !== undefined
          ? parsed.data.imageModeOverride
          : existing.imageModeOverride,
      approvalModeOverride:
        parsed.data.approvalModeOverride !== undefined
          ? parsed.data.approvalModeOverride
          : existing.approvalModeOverride,
      enabled: parsed.data.enabled ?? existing.enabled,
      nextRunAtUtc,
      updatedAt: new Date(),
    })
    .where(and(eq(schedules.id, parsed.data.id), eq(schedules.userId, userId)))
    .returning();

  return NextResponse.json({ ok: true, schedule: updated });
}

export async function DELETE(request: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const id = new URL(request.url).searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Missing schedule id.' }, { status: 400 });
  }

  const db = getDb();
  await db
    .delete(schedules)
    .where(and(eq(schedules.id, id), eq(schedules.userId, userId)));

  return NextResponse.json({ ok: true });
}

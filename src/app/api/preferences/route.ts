import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, userPreferences } from '@/db';
import { getAuthenticatedUserId } from '@/lib/auth-session';

import { ALL_POST_FORMATS, IMAGE_MODES } from '@/lib/post-formats';

const prefsSchema = z.object({
  niches: z.array(z.string().min(2).max(32)).min(1).max(10).optional(),
  tone: z.string().min(3).max(80).optional(),
  customInstructions: z.string().max(600).optional(),
  bannedPhrases: z.array(z.string().min(2).max(80)).max(25).optional(),
  brandTheme: z
    .object({
      background: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      surface: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      textPrimary: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      textMuted: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      handle: z.string().min(1).max(40),
    })
    .optional(),
  imageMode: z.enum(IMAGE_MODES).optional(),
  defaultPostFormat: z.enum(ALL_POST_FORMATS).optional(),
  approvalMode: z.enum(['MANUAL', 'AUTO']).optional(),
  includeSourceLink: z.boolean().optional(),
  textOnlyFallback: z.boolean().optional(),
  dailyPostCap: z.number().int().min(1).max(5).optional(),
  visibility: z.enum(['CONNECTIONS', 'PUBLIC']).optional(),
});

export async function GET() {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getDb();
  const [prefs] = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
    .limit(1);

  return NextResponse.json({ preferences: prefs ?? null });
}

export async function PATCH(request: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const parsed = prefsSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const db = getDb();
  await db.insert(userPreferences).values({ userId }).onConflictDoNothing();

  const [updated] = await db
    .update(userPreferences)
    .set({
      ...parsed.data,
      updatedAt: new Date(),
    })
    .where(eq(userPreferences.userId, userId))
    .returning();

  return NextResponse.json({ ok: true, preferences: updated });
}

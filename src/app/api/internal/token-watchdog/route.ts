import { NextResponse } from 'next/server';
import { eq, inArray } from 'drizzle-orm';
import { getDb, linkedinConnections, schedules, users } from '@/db';
import { verifyQStashRequest } from '@/lib/qstash';
import { shouldSendTokenWarning } from '@/lib/scheduler';
import { sendTokenExpiryEmail } from '@/lib/email';

export async function POST(request: Request) {
  const rawBody = await request.text();
  const valid = await verifyQStashRequest(request, rawBody);
  if (!valid) {
    return NextResponse.json({ error: 'Invalid QStash signature.' }, { status: 401 });
  }

  const db = getDb();
  const rows = await db
    .select({
      connectionId: linkedinConnections.id,
      userId: linkedinConnections.userId,
      expiresAt: linkedinConnections.expiresAt,
      lastWarnedStage: linkedinConnections.lastWarnedStage,
      email: users.email,
    })
    .from(linkedinConnections)
    .innerJoin(users, eq(linkedinConnections.userId, users.id))
    .where(inArray(linkedinConnections.status, ['ACTIVE', 'EXPIRING_SOON']));

  let warned = 0;
  let expired = 0;

  for (const row of rows) {
    const stage = shouldSendTokenWarning(row.expiresAt, row.lastWarnedStage);
    if (stage === null) continue;

    if (stage === 0) {
      await db
        .update(linkedinConnections)
        .set({ status: 'EXPIRED', lastWarnedStage: 0, updatedAt: new Date() })
        .where(eq(linkedinConnections.id, row.connectionId));

      await db
        .update(schedules)
        .set({ enabled: false, updatedAt: new Date() })
        .where(eq(schedules.userId, row.userId));

      expired += 1;
    } else {
      await db
        .update(linkedinConnections)
        .set({ status: 'EXPIRING_SOON', lastWarnedStage: stage, updatedAt: new Date() })
        .where(eq(linkedinConnections.id, row.connectionId));
      warned += 1;
    }

    await sendTokenExpiryEmail({ to: row.email, daysLeft: stage });
  }

  return NextResponse.json({ ok: true, warned, expired });
}

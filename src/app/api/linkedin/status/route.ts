import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { getDb, linkedinConnections } from '@/db';
import { getAuthenticatedUserId } from '@/lib/auth-session';

/**
 * Returns non-sensitive LinkedIn connection metadata for the signed-in user.
 * Because LinkPulse uses LinkedIn-only login, this powers the global status indicator
 * across AppShell, Onboarding, and Settings without prompting to reconnect again.
 */
export async function GET() {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getDb();
  const [conn] = await db
    .select({
      displayName: linkedinConnections.displayName,
      avatarUrl: linkedinConnections.avatarUrl,
      memberUrn: linkedinConnections.memberUrn,
      status: linkedinConnections.status,
      expiresAt: linkedinConnections.expiresAt,
      scopes: linkedinConnections.scopes,
    })
    .from(linkedinConnections)
    .where(eq(linkedinConnections.userId, userId))
    .limit(1);

  if (!conn) {
    return NextResponse.json({
      connected: false,
      displayName: null,
      avatarUrl: null,
      memberUrn: null,
      status: null,
      daysLeft: null,
      expiresAt: null,
      scopes: [],
    });
  }

  const daysLeft = Math.max(
    0,
    Math.ceil((conn.expiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24)),
  );

  return NextResponse.json({
    connected: conn.status === 'ACTIVE' || conn.status === 'EXPIRING_SOON',
    displayName: conn.displayName,
    avatarUrl: conn.avatarUrl,
    memberUrn: conn.memberUrn,
    status: conn.status,
    daysLeft,
    expiresAt: conn.expiresAt.toISOString(),
    scopes: conn.scopes,
  });
}

import { NextResponse } from 'next/server';
import { getDb, oauthStates } from '@/db';
import { getAuthenticatedUserId } from '@/lib/auth-session';
import { generateOAuthState } from '@/lib/crypto';
import { buildLinkedInAuthUrl } from '@/lib/linkedin/client';

/**
 * Initiates LinkedIn OAuth 2.0 + OIDC connection for the signed-in LinkPulse user.
 */
export async function GET() {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const { rawState, stateHash } = generateOAuthState();
  const db = getDb();

  await db.insert(oauthStates).values({
    stateHash,
    userId,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });

  const authUrl = buildLinkedInAuthUrl(rawState);
  return NextResponse.redirect(authUrl);
}

import { NextResponse } from 'next/server';
import { getDb, oauthStates } from '@/db';
import { generateOAuthState } from '@/lib/crypto';
import { buildLinkedInAuthUrl } from '@/lib/linkedin/client';

/**
 * Initiates LinkedIn OAuth 2.0 + OIDC connection.
 * Replace the x-user-id header lookup with your Auth.js session check in production.
 */
export async function GET(request: Request) {
  const userId = request.headers.get('x-user-id');
  if (!userId) {
    return NextResponse.json(
      { error: 'Authentication required. Connect Auth.js session before initiating OAuth.' },
      { status: 401 },
    );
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

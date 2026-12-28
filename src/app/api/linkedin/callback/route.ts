import { NextResponse } from 'next/server';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { getDb, linkedinConnections, oauthStates } from '@/db';
import { encryptSecret, hashSha256 } from '@/lib/crypto';
import { exchangeLinkedInCode, fetchLinkedInProfile } from '@/lib/linkedin/client';
import { getAppUrl } from '@/lib/env';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const rawState = url.searchParams.get('state');
  const oauthError = url.searchParams.get('error');

  if (oauthError) {
    return NextResponse.redirect(`${getAppUrl()}/dashboard?linkedin=error&reason=${encodeURIComponent(oauthError)}`);
  }

  if (!code || !rawState) {
    return NextResponse.json({ error: 'Missing OAuth code or state.' }, { status: 400 });
  }

  const db = getDb();
  const stateHash = hashSha256(rawState);

  // Atomically consume single-use CSRF state
  const [stateRow] = await db
    .update(oauthStates)
    .set({ consumedAt: new Date() })
    .where(
      and(
        eq(oauthStates.stateHash, stateHash),
        isNull(oauthStates.consumedAt),
        gt(oauthStates.expiresAt, new Date()),
      ),
    )
    .returning();

  if (!stateRow) {
    return NextResponse.json({ error: 'Invalid or expired OAuth state.' }, { status: 400 });
  }

  const tokens = await exchangeLinkedInCode(code);
  const profile = await fetchLinkedInProfile(tokens.accessToken);
  const encrypted = encryptSecret(tokens.accessToken);

  await db
    .insert(linkedinConnections)
    .values({
      userId: stateRow.userId,
      memberUrn: profile.memberUrn,
      displayName: profile.name,
      avatarUrl: profile.avatarUrl,
      encryptedAccessToken: encrypted.ciphertext,
      encryptionKeyVersion: encrypted.keyVersion,
      scopes: tokens.scopes,
      expiresAt: tokens.expiresAt,
      status: 'ACTIVE',
      lastWarnedStage: null,
      lastError: null,
    })
    .onConflictDoUpdate({
      target: linkedinConnections.userId,
      set: {
        memberUrn: profile.memberUrn,
        displayName: profile.name,
        avatarUrl: profile.avatarUrl,
        encryptedAccessToken: encrypted.ciphertext,
        encryptionKeyVersion: encrypted.keyVersion,
        scopes: tokens.scopes,
        expiresAt: tokens.expiresAt,
        status: 'ACTIVE',
        lastWarnedStage: null,
        lastError: null,
        updatedAt: new Date(),
      },
    });

  return NextResponse.redirect(`${getAppUrl()}/dashboard?linkedin=connected`);
}

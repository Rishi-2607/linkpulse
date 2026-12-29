import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, userAiCredentials } from '@/db';
import { getAuthenticatedUserId } from '@/lib/auth-session';
import { encryptSecret } from '@/lib/crypto';

const upsertSchema = z.object({
  provider: z.enum(['gemini', 'groq', 'cloudflare']),
  apiKey: z.string().min(10).max(300),
  accountId: z.string().max(100).optional(),
});

export async function GET() {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getDb();
  const rows = await db
    .select({
      id: userAiCredentials.id,
      provider: userAiCredentials.provider,
      accountId: userAiCredentials.accountId,
      isValid: userAiCredentials.isValid,
      lastVerifiedAt: userAiCredentials.lastVerifiedAt,
      createdAt: userAiCredentials.createdAt,
    })
    .from(userAiCredentials)
    .where(eq(userAiCredentials.userId, userId));

  return NextResponse.json({ credentials: rows });
}

export async function POST(request: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const parsed = upsertSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const encrypted = encryptSecret(parsed.data.apiKey.trim());
  const db = getDb();

  await db
    .insert(userAiCredentials)
    .values({
      userId,
      provider: parsed.data.provider,
      encryptedApiKey: encrypted.ciphertext,
      encryptionKeyVersion: encrypted.keyVersion,
      accountId: parsed.data.accountId?.trim() || null,
      isValid: true,
      lastVerifiedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [userAiCredentials.userId, userAiCredentials.provider],
      set: {
        encryptedApiKey: encrypted.ciphertext,
        encryptionKeyVersion: encrypted.keyVersion,
        accountId: parsed.data.accountId?.trim() || null,
        isValid: true,
        lastVerifiedAt: new Date(),
      },
    });

  return NextResponse.json({ ok: true, provider: parsed.data.provider });
}

export async function DELETE(request: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const provider = new URL(request.url).searchParams.get('provider');
  if (provider !== 'gemini' && provider !== 'groq' && provider !== 'cloudflare') {
    return NextResponse.json({ error: 'Invalid provider.' }, { status: 400 });
  }

  const db = getDb();
  await db
    .delete(userAiCredentials)
    .where(
      and(eq(userAiCredentials.userId, userId), eq(userAiCredentials.provider, provider)),
    );

  return NextResponse.json({ ok: true });
}

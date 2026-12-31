import NextAuth from 'next-auth';
import LinkedIn from 'next-auth/providers/linkedin';
import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { getDb, linkedinConnections, userPreferences, users } from '@/db';
import { encryptSecret } from '@/lib/crypto';
import {
  ACCESS_GATE_COOKIE,
  isAccessGateEnabled,
  verifyAccessGateToken,
} from '@/lib/access-gate';

const providers = [];
if (process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET) {
  providers.push(
    LinkedIn({
      clientId: process.env.LINKEDIN_CLIENT_ID,
      clientSecret: process.env.LINKEDIN_CLIENT_SECRET,
      authorization: {
        params: {
          scope: 'openid profile email w_member_social',
        },
      },
    }),
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  session: { strategy: 'jwt' },
  pages: {
    signIn: '/login',
  },
  callbacks: {
    async signIn({ user, account }) {
      if (!user.email) return false;
      if (isAccessGateEnabled()) {
        const store = await cookies();
        const unlocked = await verifyAccessGateToken(store.get(ACCESS_GATE_COOKIE)?.value);
        if (!unlocked) return false;
      }
      try {
        const db = getDb();
        const email = user.email.toLowerCase();
        const [existing] = await db
          .select({ id: users.id, status: users.status })
          .from(users)
          .where(eq(users.email, email))
          .limit(1);

        if (existing?.status === 'SUSPENDED') return false;

        let userId = existing?.id;
        if (!userId) {
          const [created] = await db
            .insert(users)
            .values({
              email,
              name: user.name ?? email.split('@')[0] ?? 'LinkPulse User',
              image: user.image ?? null,
            })
            .returning({ id: users.id });
          userId = created?.id;
        }

        if (!userId) return false;

        await db
          .insert(userPreferences)
          .values({ userId })
          .onConflictDoNothing();

        // Store the same LinkedIn OAuth token for auto/manual publishing
        if (account?.provider === 'linkedin' && account.access_token && account.providerAccountId) {
          const encrypted = encryptSecret(account.access_token);
          const expiresAt = account.expires_at
            ? new Date(account.expires_at * 1000)
            : new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
          const scopes = account.scope
            ? account.scope.split(/[,\s]+/).filter(Boolean)
            : ['openid', 'profile', 'email', 'w_member_social'];

          await db
            .insert(linkedinConnections)
            .values({
              userId,
              memberUrn: `urn:li:person:${account.providerAccountId}`,
              displayName: user.name ?? 'LinkedIn Member',
              avatarUrl: user.image ?? null,
              encryptedAccessToken: encrypted.ciphertext,
              encryptionKeyVersion: encrypted.keyVersion,
              scopes,
              expiresAt,
              status: 'ACTIVE',
              lastWarnedStage: null,
              lastError: null,
            })
            .onConflictDoUpdate({
              target: linkedinConnections.userId,
              set: {
                memberUrn: `urn:li:person:${account.providerAccountId}`,
                displayName: user.name ?? 'LinkedIn Member',
                avatarUrl: user.image ?? null,
                encryptedAccessToken: encrypted.ciphertext,
                encryptionKeyVersion: encrypted.keyVersion,
                scopes,
                expiresAt,
                status: 'ACTIVE',
                lastWarnedStage: null,
                lastError: null,
                updatedAt: new Date(),
              },
            });
        }

        return true;
      } catch (err) {
        console.error('Auth signIn DB upsert failed:', err);
        return false;
      }
    },
    async jwt({ token, user }) {
      if (user?.email) {
        try {
          const db = getDb();
          const [row] = await db
            .select({ id: users.id, role: users.role })
            .from(users)
            .where(eq(users.email, user.email.toLowerCase()))
            .limit(1);
          if (row) {
            token.userId = row.id;
            token.role = row.role;
          }
        } catch {
          // Keep existing token fields if DB lookup fails temporarily
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && typeof token.userId === 'string') {
        session.user.id = token.userId;
      }
      return session;
    },
  },
});

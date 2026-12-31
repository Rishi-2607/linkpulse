import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import LinkedIn from 'next-auth/providers/linkedin';
import { desc, eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { getDb, linkedinConnections, userPreferences, users } from '@/db';
import { encryptSecret } from '@/lib/crypto';
import {
  ACCESS_GATE_COOKIE,
  isAccessGateEnabled,
  verifyAccessGateToken,
  verifyGateCredentials,
} from '@/lib/access-gate';

async function resolveCredentialsWorkspaceUser(username: string): Promise<{
  id: string;
  email: string;
  name: string;
  role: string;
} | null> {
  const db = getDb();

  // Prefer the existing user that already has a LinkedIn publishing connection so
  // all drafts, schedules, history, and publishing tokens remain immediately active.
  const [linked] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      status: users.status,
    })
    .from(linkedinConnections)
    .innerJoin(users, eq(linkedinConnections.userId, users.id))
    .orderBy(desc(linkedinConnections.updatedAt))
    .limit(1);

  if (linked && linked.status === 'ACTIVE') {
    await db.insert(userPreferences).values({ userId: linked.id }).onConflictDoNothing();
    return { id: linked.id, email: linked.email, name: linked.name, role: linked.role };
  }

  // Fallback to deterministic local owner account
  const fallbackEmail = `${username.toLowerCase().replace(/[^a-z0-9._-]/g, '') || 'owner'}@local.linkpulse`;
  const [existing] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      status: users.status,
    })
    .from(users)
    .where(eq(users.email, fallbackEmail))
    .limit(1);

  if (existing) {
    if (existing.status === 'SUSPENDED') return null;
    await db.insert(userPreferences).values({ userId: existing.id }).onConflictDoNothing();
    return { id: existing.id, email: existing.email, name: existing.name, role: existing.role };
  }

  const [created] = await db
    .insert(users)
    .values({
      email: fallbackEmail,
      name: username,
    })
    .returning({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
    });

  if (!created) return null;
  await db.insert(userPreferences).values({ userId: created.id }).onConflictDoNothing();
  return created;
}

const providers = [];

if (isAccessGateEnabled()) {
  providers.push(
    Credentials({
      id: 'credentials',
      name: 'Credentials',
      credentials: {
        username: { label: 'Username', type: 'text' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        const username = typeof credentials?.username === 'string' ? credentials.username : '';
        const password = typeof credentials?.password === 'string' ? credentials.password : '';
        if (!username || !password) return null;

        const valid = await verifyGateCredentials(username, password);
        if (!valid) return null;

        try {
          const workspaceUser = await resolveCredentialsWorkspaceUser(username.trim());
          if (!workspaceUser) return null;
          return {
            id: workspaceUser.id,
            email: workspaceUser.email,
            name: workspaceUser.name,
          };
        } catch (err) {
          console.error('Credentials workspace user lookup failed:', err);
          return null;
        }
      },
    }),
  );
}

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

      if (account?.provider === 'linkedin' && isAccessGateEnabled()) {
        const store = await cookies();
        const unlocked = await verifyAccessGateToken(store.get(ACCESS_GATE_COOKIE)?.value);
        if (!unlocked) return false;
      }

      if (account?.provider === 'credentials') {
        return true;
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

        // Store the LinkedIn OAuth token for auto/manual publishing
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
      if (user?.id) {
        token.userId = user.id;
      }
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

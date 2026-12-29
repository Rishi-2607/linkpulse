import NextAuth from 'next-auth';
import GitHub from 'next-auth/providers/github';
import Google from 'next-auth/providers/google';
import { eq } from 'drizzle-orm';
import { getDb, userPreferences, users } from '@/db';

const providers = [];
if (process.env.AUTH_GITHUB_ID && process.env.AUTH_GITHUB_SECRET) {
  providers.push(
    GitHub({
      clientId: process.env.AUTH_GITHUB_ID,
      clientSecret: process.env.AUTH_GITHUB_SECRET,
    }),
  );
}
if (process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET) {
  providers.push(
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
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
    async signIn({ user }) {
      if (!user.email) return false;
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

        if (userId) {
          await db
            .insert(userPreferences)
            .values({ userId })
            .onConflictDoNothing();
        }
        return Boolean(userId);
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

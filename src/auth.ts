import { DrizzleAdapter } from '@auth/drizzle-adapter';
import NextAuth from 'next-auth';
import Google from 'next-auth/providers/google';
import { authSessionsTable } from '@/db/auth-adapter-tables';
import { getDb } from '@/db/client';
import { accounts, users, verificationTokens } from '@/db/schema';

function isInstitutionalEmail(email: unknown): email is string {
  if (typeof email !== 'string') return false;
  const normalized = email.trim().toLowerCase();
  return (
    normalized.endsWith('@vitstudent.ac.in') ||
    normalized.endsWith('@vit.ac.in')
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth(() => ({
  adapter: DrizzleAdapter(getDb(), {
    usersTable: users,
    accountsTable: accounts,
    sessionsTable: authSessionsTable,
    verificationTokensTable: verificationTokens,
  }),
  secret: process.env.AUTH_SECRET,
  session: { strategy: 'database' },
  providers: [
    Google({
      profile(profile) {
        return {
          id: profile.sub,
          name:
            typeof profile.name === 'string' && profile.name.trim()
              ? profile.name
              : profile.email,
          email: profile.email,
          image: profile.picture,
          emailVerified: profile.email_verified ? new Date() : null,
        };
      },
    }),
  ],
  callbacks: {
    async signIn({ account, profile }) {
      return (
        account?.provider === 'google' &&
        profile?.email_verified === true &&
        isInstitutionalEmail(profile.email)
      );
    },
    async session({ session, user }) {
      if (session.user) {
        session.user.id = user.id;
      }
      return session;
    },
  },
}));

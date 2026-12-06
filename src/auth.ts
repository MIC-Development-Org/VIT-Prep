import { DrizzleAdapter } from '@auth/drizzle-adapter';
import NextAuth from 'next-auth';
import Google from 'next-auth/providers/google';
import { getDb } from '@/db/client';
import { accounts, sessions, users, verificationTokens } from '@/db/schema';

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
    sessionsTable: sessions,
    verificationTokensTable: verificationTokens,
  }),
  secret: process.env.AUTH_SECRET,
  session: { strategy: 'database' },
  providers: [Google],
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

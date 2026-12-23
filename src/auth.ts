import { MongoDBAdapter } from '@auth/mongodb-adapter';
import NextAuth from 'next-auth';
import Google from 'next-auth/providers/google';
import {
  escapeRegex,
  getCanonicalUserId,
  getCollections,
  getMongoClient,
} from '@/db/client';
import { resolveRoleForEmail } from '@/lib/role-assignment';

function isInstitutionalEmail(email: unknown): email is string {
  if (typeof email !== 'string') return false;
  const normalized = email.trim().toLowerCase();
  return (
    normalized.endsWith('@vitstudent.ac.in') ||
    normalized.endsWith('@vit.ac.in')
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth(() => ({
  adapter: MongoDBAdapter(getMongoClient(), {
    databaseName: process.env.MONGODB_DB?.trim() || 'vitprep',
  }),
  secret: process.env.AUTH_SECRET,
  session: { strategy: 'database' },
  providers: [
    Google({
      profile(profile) {
        const now = new Date();
        return {
          id: profile.sub,
          name:
            typeof profile.name === 'string' && profile.name.trim()
              ? profile.name
              : profile.email,
          email: profile.email,
          image: profile.picture,
          emailVerified: profile.email_verified ? now : null,
          role: resolveRoleForEmail(profile.email),
          reputation: 0,
          isVerified: false,
          disabled: false,
          createdAt: now,
          updatedAt: now,
        };
      },
    }),
  ],
  callbacks: {
    async signIn({ account, profile }) {
      const emailAllowed =
        account?.provider === 'google' &&
        profile?.email_verified === true &&
        isInstitutionalEmail(profile.email);
      if (!emailAllowed || typeof profile.email !== 'string') return false;

      const normalizedEmail = profile.email.trim().toLowerCase();
      const { users } = await getCollections();
      const existingUser = await users.findOne(
        { email: { $regex: `^${escapeRegex(normalizedEmail)}$`, $options: 'i' } },
        { projection: { _id: 1, id: 1, role: 1, disabled: 1 } },
      );

      if (existingUser?.disabled) return false;

      const expectedRole = resolveRoleForEmail(profile.email);
      if (existingUser) {
        const canonicalId = getCanonicalUserId(existingUser);
        if (existingUser.role !== expectedRole || !existingUser.id) {
          await users.updateOne(
            { _id: existingUser._id },
            {
              $set: {
                id: canonicalId,
                role: expectedRole,
                updatedAt: new Date(),
              },
            },
          );
        }
      }

      return true;
    },
    async session({ session, user }) {
      if (session.user) {
        session.user.id = user.id;
      }
      return session;
    },
  },
}));

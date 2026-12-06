import 'server-only';

import { eq } from 'drizzle-orm';
import { auth } from '@/auth';
import { getDb } from '@/db/client';
import { users } from '@/db/schema';
import { getGuestIdentity } from '@/lib/guest-identity';
import {
  validateAuthenticatedUserIdentity,
  type RequesterIdentity,
} from '@/lib/resource-access';

export async function resolveRequesterIdentity(
  request: Request,
): Promise<RequesterIdentity> {
  const session = await auth();
  if (session?.user?.id) {
    const [user] = await getDb()
      .select({ id: users.id, role: users.role, disabled: users.disabled })
      .from(users)
      .where(eq(users.id, session.user.id))
      .limit(1);

    return validateAuthenticatedUserIdentity(session.user.id, user);
  }

  const guestId = await getGuestIdentity(request, process.env.AUTH_SECRET);
  return guestId
    ? { kind: 'guest', id: guestId }
    : { kind: 'anonymous' };
}

export async function getAuthenticatedUser(request: Request) {
  const identity = await resolveRequesterIdentity(request);
  return identity.kind === 'user' ? identity.id : null;
}

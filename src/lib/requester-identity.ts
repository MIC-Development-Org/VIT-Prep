import 'server-only';

import { auth } from '@/auth';
import {
  getCanonicalUserId,
  getCollections,
  userIdFilter,
} from '@/db/client';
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
    const { users } = await getCollections();
    const user = await users.findOne(userIdFilter(session.user.id), {
      projection: { _id: 1, id: 1, role: 1, disabled: 1 },
    });

    return validateAuthenticatedUserIdentity(
      session.user.id,
      user
        ? {
            id: getCanonicalUserId(user),
            role: user.role ?? 'student',
            disabled: Boolean(user.disabled),
          }
        : undefined,
    );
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

import { connection, NextResponse } from 'next/server';
import {
  getCanonicalUserId,
  getCollections,
  userIdFilter,
} from '@/db/client';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import { getEffectiveRoles } from '@/lib/role-assignment';

export async function GET(request: Request) {
  await connection();
  const headers = {
    'Cache-Control': 'private, no-store',
    'CDN-Cache-Control': 'no-store',
    'Cloudflare-CDN-Cache-Control': 'no-store',
  };
  try {
    const identity = await resolveRequesterIdentity(request);
    if (identity.kind === 'user') {
      const { users } = await getCollections();
      const user = await users.findOne(userIdFilter(identity.id), {
        projection: { _id: 1, id: 1, name: 1 },
      });
      if (!user) {
        return NextResponse.json(
          { error: 'Authenticated user is unavailable.' },
          { status: 401, headers },
        );
      }
      return NextResponse.json(
        {
          authenticated: true,
          id: getCanonicalUserId(user),
          name: user.name,
          role: identity.role,
          roles: getEffectiveRoles(identity.role),
        },
        { headers },
      );
    }
    return NextResponse.json(
      { authenticated: false, role: null },
      { headers },
    );
  } catch (error) {
    console.error('Current user lookup failed.', error);
    return NextResponse.json(
      { error: 'Current user is temporarily unavailable.' },
      { status: 503, headers },
    );
  }
}

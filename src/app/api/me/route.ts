import { eq } from 'drizzle-orm';
import { connection, NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { users } from '@/db/schema';
import { resolveRequesterIdentity } from '@/lib/requester-identity';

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
      const [user] = await getDb()
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(eq(users.id, identity.id))
        .limit(1);
      if (!user) {
        return NextResponse.json(
          { error: 'Authenticated user is unavailable.' },
          { status: 401, headers },
        );
      }
      return NextResponse.json(
        {
          authenticated: true,
          id: user.id,
          name: user.name,
          role: identity.role,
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

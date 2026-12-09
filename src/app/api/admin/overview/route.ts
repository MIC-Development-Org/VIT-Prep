import { connection, NextResponse } from 'next/server';
import { getCanonicalUserId, getCollections } from '@/db/client';
import { resolveRequesterIdentity } from '@/lib/requester-identity';

function jsonNoStore(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'CDN-Cache-Control': 'no-store',
      'Cloudflare-CDN-Cache-Control': 'no-store',
    },
  });
}

export async function GET(request: Request) {
  await connection();
  try {
    const identity = await resolveRequesterIdentity(request);
    if (identity.kind !== 'user' || identity.role !== 'admin') {
      return jsonNoStore({ error: 'Admin permission required.' }, 403);
    }

    const { users, resourceFiles } = await getCollections();
    const [userRows, resourceRows] = await Promise.all([
      users
        .find(
          {},
          {
            projection: {
              _id: 1,
              id: 1,
              name: 1,
              email: 1,
              role: 1,
              disabled: 1,
              createdAt: 1,
            },
          },
        )
        .sort({ createdAt: -1 })
        .toArray(),
      resourceFiles
        .find({ deletedAt: null }, { projection: { status: 1 } })
        .toArray(),
    ]);

    const roleCounts = userRows.reduce<Record<string, number>>((acc, u) => {
      const role = u.role ?? 'student';
      acc[role] = (acc[role] ?? 0) + 1;
      return acc;
    }, {});

    const statusCounts = resourceRows.reduce<Record<string, number>>(
      (acc, r) => {
        acc[r.status] = (acc[r.status] ?? 0) + 1;
        return acc;
      },
      {},
    );

    return jsonNoStore({
      users: userRows.map((u) => ({
        id: getCanonicalUserId(u),
        name: u.name,
        email: u.email,
        role: u.role ?? 'student',
        disabled: Boolean(u.disabled),
        createdAt: (u.createdAt ?? new Date()).toISOString(),
      })),
      roleCounts,
      statusCounts,
    });
  } catch (error) {
    console.error('Admin overview lookup failed.', error);
    return jsonNoStore(
      { error: 'Admin overview is temporarily unavailable.' },
      503,
    );
  }
}

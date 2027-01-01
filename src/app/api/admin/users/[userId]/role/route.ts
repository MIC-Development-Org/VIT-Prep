import { connection, NextResponse } from 'next/server';
import {
  getCanonicalUserId,
  getCollections,
  userIdFilter,
} from '@/db/client';
import { resolveRequesterIdentity } from '@/lib/requester-identity';
import type { UserRole } from '@/types';

const ALLOWED_ROLES: readonly UserRole[] = [
  'student',
  'contributor',
  'moderator',
  'admin',
];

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

export async function PATCH(
  request: Request,
  context: { params: Promise<{ userId: string }> },
) {
  await connection();
  try {
    const identity = await resolveRequesterIdentity(request);
    if (identity.kind !== 'user' || identity.role !== 'admin') {
      return jsonNoStore({ error: 'Admin permission required.' }, 403);
    }

    const { userId } = await context.params;
    if (!userId || userId.length > 80) {
      return jsonNoStore({ error: 'Invalid user ID.' }, 400);
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonNoStore({ error: 'Invalid JSON request.' }, 400);
    }

    const role =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>).role
        : null;
    if (
      typeof role !== 'string' ||
      !ALLOWED_ROLES.includes(role as UserRole)
    ) {
      return jsonNoStore({ error: 'Invalid role.' }, 400);
    }

    const { users } = await getCollections();
    const updated = await users.findOneAndUpdate(
      userIdFilter(userId),
      { $set: { role: role as UserRole, updatedAt: new Date() } },
      { returnDocument: 'after' },
    );

    if (!updated) {
      return jsonNoStore({ error: 'User not found.' }, 404);
    }

    return jsonNoStore({
      id: getCanonicalUserId(updated),
      name: updated.name,
      email: updated.email,
      role: updated.role,
    });
  } catch (error) {
    console.error('Admin role update failed.', error);
    return jsonNoStore(
      { error: 'Unable to update user role right now.' },
      503,
    );
  }
}

import { NextResponse } from 'next/server';
import { getAuthenticatedUserProfile } from '@/lib/auth';
import { canAdminister, isValidRole } from '@/lib/permissions';
import { updateUserRole } from '@/lib/users';

/**
 * PATCH /api/users/[id]/role
 * Admin-only: Escalate or change user role (Student -> Contributor -> Moderator -> Admin)
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const caller = await getAuthenticatedUserProfile(request);
  if (!caller) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  if (!canAdminister(caller.role)) {
    return NextResponse.json(
      { error: 'Forbidden: Admin privilege required to modify user roles.' },
      { status: 403 },
    );
  }

  const { id: targetUserId } = await context.params;
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const { role } = body;
  if (!isValidRole(role)) {
    return NextResponse.json(
      { error: 'Invalid role. Must be one of: student, contributor, moderator, admin.' },
      { status: 400 },
    );
  }

  try {
    const updated = await updateUserRole(targetUserId, role);
    if (!updated) {
      return NextResponse.json({ error: 'Target user not found.' }, { status: 404 });
    }

    return NextResponse.json({
      message: `User role successfully updated to ${role}.`,
      profile: updated,
    });
  } catch (error) {
    console.error('Failed to update role:', error);
    return NextResponse.json({ error: 'Failed to update user role.' }, { status: 500 });
  }
}

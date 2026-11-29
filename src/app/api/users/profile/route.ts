import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth';
import { createUser, getUserByEmail, getUserById, updateUserProfile } from '@/lib/users';

/**
 * GET /api/users/profile
 * Retrieves profile for the authenticated user or by ?userId query parameter
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const targetId = searchParams.get('userId') || (await getAuthenticatedUser(request));

  if (!targetId) {
    return NextResponse.json(
      { error: 'Authentication required or provide a userId parameter.' },
      { status: 401 },
    );
  }

  const profile = await getUserById(targetId);
  if (!profile) {
    return NextResponse.json({ error: 'User profile not found.' }, { status: 404 });
  }

  return NextResponse.json({ profile });
}

/**
 * PUT /api/users/profile
 * Updates student registration number, department, or display name
 */
export async function PUT(request: Request) {
  const userId = await getAuthenticatedUser(request);
  if (!userId) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const { name, regNo, department, image } = body;

  // Basic validation for VIT Registration format if provided (e.g., 21BCE1234)
  if (typeof regNo === 'string' && regNo.trim().length > 0) {
    const cleanReg = regNo.trim().toUpperCase();
    if (!/^\d{2}[A-Z]{3}\d{4,5}$/.test(cleanReg)) {
      return NextResponse.json(
        { error: 'Invalid VIT registration number format (e.g. 21BCE1234).' },
        { status: 400 },
      );
    }
  }

  try {
    const updated = await updateUserProfile(userId, {
      name: typeof name === 'string' ? name : undefined,
      regNo: typeof regNo === 'string' ? regNo : undefined,
      department: typeof department === 'string' ? department : undefined,
      image: typeof image === 'string' ? image : undefined,
    });

    if (!updated) {
      return NextResponse.json({ error: 'User not found.' }, { status: 404 });
    }

    return NextResponse.json({ profile: updated });
  } catch (error: unknown) {
    console.error('Failed to update profile:', error);
    return NextResponse.json(
      { error: 'Failed to update profile. Registration number may already be in use.' },
      { status: 409 },
    );
  }
}

/**
 * POST /api/users/profile
 * Onboards / creates a new student profile
 */
export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const { name, email, regNo, department, role, image } = body;
  if (typeof name !== 'string' || !name.trim()) {
    return NextResponse.json({ error: 'Name is required.' }, { status: 400 });
  }
  if (typeof email !== 'string' || !email.includes('@')) {
    return NextResponse.json({ error: 'A valid email is required.' }, { status: 400 });
  }

  const existing = await getUserByEmail(email);
  if (existing) {
    return NextResponse.json({ error: 'User with this email already exists.' }, { status: 409 });
  }

  try {
    const newUser = await createUser({
      name,
      email,
      regNo: typeof regNo === 'string' ? regNo : undefined,
      department: typeof department === 'string' ? department : undefined,
      role: typeof role === 'string' && ['student', 'contributor', 'moderator', 'admin'].includes(role)
        ? (role as any)
        : 'student',
      image: typeof image === 'string' ? image : undefined,
    });

    return NextResponse.json({ profile: newUser }, { status: 201 });
  } catch (err: unknown) {
    console.error('Failed to create user:', err);
    return NextResponse.json({ error: 'Failed to create user profile.' }, { status: 500 });
  }
}

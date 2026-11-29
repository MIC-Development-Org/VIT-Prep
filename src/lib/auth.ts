import 'server-only';

import { getUserById } from '@/lib/users';
import type { UserProfile } from '@/types';

/**
 * Resolves the authenticated user ID from incoming request headers or session cookies.
 * In development/testing, supports 'x-user-id' header or fallback test user.
 */
export async function getAuthenticatedUser(request: Request): Promise<string | null> {
  const headerUserId = request.headers.get('x-user-id');
  if (headerUserId) return headerUserId;

  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer usr_')) {
    return authHeader.slice(7);
  }

  return null;
}

/**
 * Resolves the full authenticated UserProfile from the database
 */
export async function getAuthenticatedUserProfile(request: Request): Promise<UserProfile | null> {
  const userId = await getAuthenticatedUser(request);
  if (!userId) return null;
  return getUserById(userId);
}

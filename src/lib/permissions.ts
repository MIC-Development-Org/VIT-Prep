import type { UserRole } from '@/types';

export const ROLE_HIERARCHY: Record<UserRole, number> = {
  student: 1,
  contributor: 2,
  moderator: 3,
  admin: 4,
};

export const ALL_ROLES: UserRole[] = ['student', 'contributor', 'moderator', 'admin'];

export function isValidRole(role: unknown): role is UserRole {
  return typeof role === 'string' && ALL_ROLES.includes(role as UserRole);
}

/**
 * Checks whether userRole has at least the privilege level of requiredRole
 */
export function hasMinimumRole(userRole: UserRole, requiredRole: UserRole): boolean {
  return (ROLE_HIERARCHY[userRole] ?? 0) >= (ROLE_HIERARCHY[requiredRole] ?? 99);
}

/**
 * Permissions for study resource uploading
 * Students can upload, but contributors/moderators/admins have higher upload privileges
 */
export function canUpload(role: UserRole): boolean {
  return hasMinimumRole(role, 'student');
}

/**
 * Permissions to review, approve, or reject contributor submissions
 */
export function canModerate(role: UserRole): boolean {
  return hasMinimumRole(role, 'moderator');
}

/**
 * Permissions for administrative control: user role escalation, catalog management, system logs
 */
export function canAdminister(role: UserRole): boolean {
  return hasMinimumRole(role, 'admin');
}

/**
 * Checks if user is eligible to automatically graduate from student to contributor
 * e.g., verified registration number and at least 1 approved resource (or 20+ reputation)
 */
export function isEligibleForContributor(reputation: number, isVerified: boolean): boolean {
  return isVerified || reputation >= 20;
}

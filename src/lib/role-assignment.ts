import type { UserRole } from '@/types';

export const SUPER_ADMIN_EMAIL = 'pranav.elangovel2025@vitstudent.ac.in';

/**
 * Resolves the canonical application role for a Google-authenticated email.
 * The designated admin account receives 'admin' (which grants both moderator
 * and admin permissions); all other accounts receive 'student'.
 */
export function resolveRoleForEmail(email: string | null | undefined): UserRole {
  if (typeof email !== 'string') return 'student';
  return email.trim().toLowerCase() === SUPER_ADMIN_EMAIL ? 'admin' : 'student';
}

/**
 * Expands a canonical role into the effective role list exposed to clients.
 */
export function getEffectiveRoles(role: UserRole): UserRole[] {
  return role === 'admin' ? ['moderator', 'admin'] : [role];
}

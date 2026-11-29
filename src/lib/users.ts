import 'server-only';

import { desc, eq, sql } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { reputationLogs, uploadRecords, users } from '@/db/schema';
import type { UserProfile, UserRole } from '@/types';

function mapUserRow(row: typeof users.$inferSelect): UserProfile {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    emailVerified: row.emailVerified,
    image: row.image,
    regNo: row.regNo,
    department: row.department,
    role: row.role as UserRole,
    reputation: row.reputation,
    isVerified: row.isVerified,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Fetch a user profile by internal ID
 */
export async function getUserById(id: string): Promise<UserProfile | null> {
  const [row] = await getDb()
    .select()
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  return row ? mapUserRow(row) : null;
}

/**
 * Fetch a user profile by email address
 */
export async function getUserByEmail(email: string): Promise<UserProfile | null> {
  const [row] = await getDb()
    .select()
    .from(users)
    .where(eq(users.email, email.toLowerCase().trim()))
    .limit(1);
  return row ? mapUserRow(row) : null;
}

/**
 * Create or register a new user in the database
 */
export async function createUser(data: {
  name: string;
  email: string;
  regNo?: string;
  department?: string;
  role?: UserRole;
  image?: string;
}): Promise<UserProfile> {
  const [row] = await getDb()
    .insert(users)
    .values({
      name: data.name.trim(),
      email: data.email.toLowerCase().trim(),
      regNo: data.regNo?.toUpperCase().trim() || null,
      department: data.department?.trim() || null,
      role: data.role || 'student',
      image: data.image || null,
    })
    .returning();

  return mapUserRow(row);
}

/**
 * Update student profile info (registration number, department, name, avatar)
 */
export async function updateUserProfile(
  id: string,
  data: {
    name?: string;
    regNo?: string;
    department?: string;
    image?: string;
  },
): Promise<UserProfile | null> {
  const updatePayload: Record<string, unknown> = {
    updatedAt: new Date(),
  };

  if (data.name !== undefined) updatePayload.name = data.name.trim();
  if (data.regNo !== undefined) updatePayload.regNo = data.regNo.toUpperCase().trim() || null;
  if (data.department !== undefined) updatePayload.department = data.department.trim() || null;
  if (data.image !== undefined) updatePayload.image = data.image || null;

  const [row] = await getDb()
    .update(users)
    .set(updatePayload)
    .where(eq(users.id, id))
    .returning();

  return row ? mapUserRow(row) : null;
}

/**
 * Update user role (student, contributor, moderator, admin)
 */
export async function updateUserRole(id: string, role: UserRole): Promise<UserProfile | null> {
  const [row] = await getDb()
    .update(users)
    .set({ role, updatedAt: new Date() })
    .where(eq(users.id, id))
    .returning();

  return row ? mapUserRow(row) : null;
}

/**
 * Award reputation points and record an audit log in reputation_logs
 */
export async function awardReputation(params: {
  userId: string;
  points: number;
  action: string;
  resourceId?: string;
  notes?: string;
}): Promise<{ newReputation: number }> {
  const db = getDb();

  // 1. Insert audit log
  await db.insert(reputationLogs).values({
    userId: params.userId,
    action: params.action,
    points: params.points,
    resourceId: params.resourceId || null,
    notes: params.notes || null,
  });

  // 2. Increment user reputation
  const [updatedUser] = await db
    .update(users)
    .set({
      reputation: sql`${users.reputation} + ${params.points}`,
      updatedAt: new Date(),
    })
    .where(eq(users.id, params.userId))
    .returning({ reputation: users.reputation });

  return { newReputation: updatedUser?.reputation ?? 0 };
}

/**
 * Fetch top contributors ranked by reputation score
 */
export async function getTopContributors(limit = 10): Promise<UserProfile[]> {
  const rows = await getDb()
    .select()
    .from(users)
    .orderBy(desc(users.reputation))
    .limit(limit);

  return rows.map(mapUserRow);
}

/**
 * Fetch recent uploads for a user
 */
export async function getUserUploads(userId: string) {
  return getDb()
    .select()
    .from(uploadRecords)
    .where(eq(uploadRecords.uploaderId, userId))
    .orderBy(desc(uploadRecords.createdAt));
}

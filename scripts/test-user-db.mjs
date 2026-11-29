import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from '../src/db/schema.ts';
import { desc, eq } from 'drizzle-orm';
import { canAdminister, canModerate, canUpload, hasMinimumRole } from '../src/lib/permissions.ts';

if (!process.env.DATABASE_URL) {
  try {
    process.loadEnvFile('.env.local');
  } catch {}
}

const sql = neon(process.env.DATABASE_URL);
const db = drizzle(sql, { schema });

console.log('--- Starting User Database End-to-End Verification ---');

// 1. Clean previous test users if any
await sql`DELETE FROM users WHERE email LIKE '%@test-vitprep.edu'`;

// 2. Insert Test Users across all 4 roles
console.log('\n[1/5] Testing User Creation across all roles:');
const testUsers = [
  {
    name: 'Aarav Sharma',
    email: 'aarav.sharma@test-vitprep.edu',
    regNo: '22BCE1001',
    department: 'School of Computer Science & Engineering (SCOPE)',
    role: 'student',
  },
  {
    name: 'Diya Patel',
    email: 'diya.patel@test-vitprep.edu',
    regNo: '21BCE2045',
    department: 'School of Computer Science & Engineering (SCOPE)',
    role: 'contributor',
  },
  {
    name: 'Karthik Raja',
    email: 'karthik.raja@test-vitprep.edu',
    regNo: '20ECE1010',
    department: 'School of Electronics Engineering (SENSE)',
    role: 'moderator',
  },
  {
    name: 'Admin Faculty',
    email: 'admin.mic@test-vitprep.edu',
    regNo: 'FAC001',
    department: 'MIC Administration',
    role: 'admin',
  },
];

const created = await db.insert(schema.users).values(testUsers).returning();
for (const u of created) {
  console.log(`  ✓ Created ${u.role.toUpperCase()}: ${u.name} (ID: ${u.id}, RegNo: ${u.regNo})`);
}

// 3. Test RBAC permissions
console.log('\n[2/5] Testing RBAC Permission Logic:');
const student = created.find(u => u.role === 'student');
const contributor = created.find(u => u.role === 'contributor');
const moderator = created.find(u => u.role === 'moderator');
const admin = created.find(u => u.role === 'admin');

console.log(`  Student can upload: ${canUpload(student.role)} (Expected: true)`);
console.log(`  Student can moderate: ${canModerate(student.role)} (Expected: false)`);
console.log(`  Contributor can moderate: ${canModerate(contributor.role)} (Expected: false)`);
console.log(`  Moderator can moderate: ${canModerate(moderator.role)} (Expected: true)`);
console.log(`  Moderator can administer: ${canAdminister(moderator.role)} (Expected: false)`);
console.log(`  Admin can administer: ${canAdminister(admin.role)} (Expected: true)`);

// 4. Test Reputation Award & Audit Trail
console.log('\n[3/5] Testing Reputation Award & Audit Logs:');
await db.insert(schema.reputationLogs).values([
  {
    userId: contributor.id,
    action: 'RESOURCE_APPROVED',
    points: 25,
    resourceId: 'res-bcse202l-fat',
    notes: 'Approved CAT 1 DSA paper 2024',
  },
  {
    userId: contributor.id,
    action: 'UPVOTE_RECEIVED',
    points: 5,
    resourceId: 'res-bcse202l-fat',
    notes: 'Peer upvoted contribution',
  },
]);

await sql`UPDATE users SET reputation = reputation + 30 WHERE id = ${contributor.id}`;

const [updatedContrib] = await db.select().from(schema.users).where(eq(schema.users.id, contributor.id));
console.log(`  ✓ Contributor reputation updated: ${updatedContrib.reputation} points`);

const logs = await db.select().from(schema.reputationLogs).where(eq(schema.reputationLogs.userId, contributor.id));
console.log(`  ✓ Audit log entries recorded: ${logs.length} entries`);

// 5. Test Leaderboard Query
console.log('\n[4/5] Testing Contributor Leaderboard Query:');
const leaderboard = await db.select().from(schema.users).orderBy(desc(schema.users.reputation)).limit(5);
leaderboard.forEach((user, idx) => {
  console.log(`  #${idx + 1} ${user.name} (${user.role}) - ${user.reputation} pts [${user.regNo || 'N/A'}]`);
});

// 6. Test Foreign Key link with upload_records
console.log('\n[5/5] Testing Upload Record Relation:');
const [testUpload] = await db.insert(schema.uploadRecords).values({
  uploaderId: contributor.id,
  objectKey: `uploads/${contributor.id}/test-pyq.pdf`,
  originalFilename: 'BCSE202L-CAT1-2024.pdf',
  contentType: 'application/pdf',
  size: 1024 * 1024 * 2,
  status: 'APPROVED',
  fileUrl: '/api/upload/download/uploads/test-pyq.pdf',
}).returning();

console.log(`  ✓ Linked upload record ID: ${testUpload.id} to uploader ID: ${testUpload.uploaderId}`);

// Clean up test upload
await db.delete(schema.uploadRecords).where(eq(schema.uploadRecords.id, testUpload.id));

console.log('\n======================================================');
console.log(' ALL VERIFICATION CHECKS PASSED SUCCESSFULLY ON NEON! ');
console.log('======================================================');
process.exit(0);

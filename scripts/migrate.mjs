import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import { migrate } from 'drizzle-orm/neon-http/migrator';

if (!process.env.DATABASE_URL) {
  try {
    process.loadEnvFile('.env.local');
  } catch {}
}

const sql = neon(process.env.DATABASE_URL);
const db = drizzle(sql);

console.log('Running migration prep...');

// 1. Ensure drizzle migration tracker exists
await sql`CREATE SCHEMA IF NOT EXISTS drizzle`;
await sql`
  CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
    id SERIAL PRIMARY KEY,
    hash text NOT NULL,
    created_at bigint
  )
`;

// 2. Mark 0000 as already applied since upload_records already exists in DB
const existing0000 = await sql`SELECT id FROM drizzle.__drizzle_migrations WHERE created_at = 1793874102491`;
if (existing0000.length === 0) {
  await sql`
    INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
    VALUES ('0000_silky_sue_storm_hash', 1793874102491)
  `;
  console.log('Recorded existing 0000 migration.');
}

// 3. Drop NOT NULL on upload_records.uploader_id and nullify test strings
await sql`ALTER TABLE upload_records ALTER COLUMN uploader_id DROP NOT NULL`;
await sql`
  UPDATE upload_records
  SET uploader_id = NULL
  WHERE uploader_id = 'test-user'
`;

// 4. Run Drizzle migrations
console.log('Applying pending Drizzle migrations to Neon...');
await migrate(db, { migrationsFolder: './drizzle' });
console.log('SUCCESS: All database tables and relations created successfully in Neon!');

process.exit(0);

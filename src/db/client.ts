import 'server-only';

import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

let db: ReturnType<typeof drizzle<typeof schema>> | undefined;

export function getDb() {
  if (!db) {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      throw new Error('DATABASE_URL is not configured.');
    }

    const connection = postgres(databaseUrl, {
      max: 5,
      prepare: false,
    });
    db = drizzle(connection, { schema });
  }

  return db;
}

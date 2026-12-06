import {
  boolean,
  check,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';

export const users = pgTable('user', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  name: text('name'),
  email: text('email').notNull().unique(),
  emailVerified: timestamp('email_verified', { withTimezone: true }),
  image: text('image'),
  role: varchar('role', { length: 20 }).notNull().default('student'),
  disabled: boolean('disabled').notNull().default(false),
}, (table) => [
  check(
    'user_role_check',
    sql`${table.role} in ('student', 'contributor', 'moderator', 'admin')`,
  ),
]);

export const accounts = pgTable(
  'account',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 255 }).notNull(),
    provider: varchar('provider', { length: 255 }).notNull(),
    providerAccountId: varchar('provider_account_id', { length: 255 }).notNull(),
    refresh_token: text('refresh_token'),
    access_token: text('access_token'),
    expires_at: integer('expires_at'),
    token_type: varchar('token_type', { length: 255 }),
    scope: text('scope'),
    id_token: text('id_token'),
    session_state: varchar('session_state', { length: 255 }),
  },
  (table) => [primaryKey({ columns: [table.provider, table.providerAccountId] })],
);

export const sessions = pgTable('session', {
  sessionToken: text('session_token').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  expires: timestamp('expires', { withTimezone: true }).notNull(),
});

export const verificationTokens = pgTable(
  'verification_token',
  {
    identifier: text('identifier').notNull(),
    token: text('token').notNull(),
    expires: timestamp('expires', { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.identifier, table.token] })],
);

export const resourceFiles = pgTable(
  'resource_files',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    uploaderId: text('uploader_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    objectKey: text('object_key').notNull().unique(),
    contentType: varchar('content_type', { length: 127 }).notNull(),
    contentLength: integer('content_length').notNull(),
    status: varchar('status', { length: 32 }).notNull().default('PENDING'),
    visibility: varchar('visibility', { length: 16 }).notNull().default('PRIVATE'),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('resource_files_content_length_check', sql`${table.contentLength} > 0`),
    check(
      'resource_files_status_check',
      sql`${table.status} in ('PENDING', 'APPROVED', 'CHANGES_REQUESTED', 'REJECTED')`,
    ),
    check(
      'resource_files_visibility_check',
      sql`${table.visibility} in ('PUBLIC', 'PRIVATE')`,
    ),
    check(
      'resource_files_object_key_check',
      sql`${table.objectKey} ~ '^uploads/[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*$' and ${table.objectKey} !~ '(^|/)\\.\\.?(/|$)'`,
    ),
  ],
);

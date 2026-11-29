import {
  boolean,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------
export const userRoleEnum = pgEnum('user_role', [
  'student',
  'contributor',
  'moderator',
  'admin',
]);

export const resourceStatusEnum = pgEnum('resource_status', [
  'PENDING',
  'APPROVED',
  'CHANGES_REQUESTED',
  'REJECTED',
]);

// ---------------------------------------------------------------------------
// Users Table (Profiles, Role-Based Access, Student Identity, Reputation)
// ---------------------------------------------------------------------------
export const users = pgTable(
  'users',
  {
    id: varchar('id', { length: 80 })
      .$defaultFn(() => crypto.randomUUID())
      .primaryKey(),
    name: varchar('name', { length: 255 }).notNull(),
    email: varchar('email', { length: 255 }).notNull(),
    emailVerified: timestamp('email_verified', { withTimezone: true }),
    image: text('image'),
    regNo: varchar('reg_no', { length: 20 }),
    department: varchar('department', { length: 120 }),
    role: userRoleEnum('role').notNull().default('student'),
    reputation: integer('reputation').notNull().default(0),
    isVerified: boolean('is_verified').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('users_email_unique').on(table.email),
    unique('users_reg_no_unique').on(table.regNo),
  ],
);

// ---------------------------------------------------------------------------
// Accounts Table (OAuth Providers e.g. Google OAuth)
// ---------------------------------------------------------------------------
export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: varchar('user_id', { length: 80 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 255 }).notNull(),
    provider: varchar('provider', { length: 255 }).notNull(),
    providerAccountId: varchar('provider_account_id', { length: 255 }).notNull(),
    refreshToken: text('refresh_token'),
    accessToken: text('access_token'),
    expiresAt: integer('expires_at'),
    tokenType: varchar('token_type', { length: 255 }),
    scope: text('scope'),
    idToken: text('id_token'),
    sessionState: text('session_state'),
  },
  (table) => [
    unique('accounts_provider_provider_account_id_unique').on(
      table.provider,
      table.providerAccountId,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Sessions Table (Persistent Authentication Sessions)
// ---------------------------------------------------------------------------
export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sessionToken: varchar('session_token', { length: 255 }).notNull(),
    userId: varchar('user_id', { length: 80 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expires: timestamp('expires', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique('sessions_session_token_unique').on(table.sessionToken),
  ],
);

// ---------------------------------------------------------------------------
// Verification Tokens Table (Auth.js Email / Passwordless Tokens)
// ---------------------------------------------------------------------------
export const verificationTokens = pgTable(
  'verification_tokens',
  {
    identifier: varchar('identifier', { length: 255 }).notNull(),
    token: varchar('token', { length: 255 }).notNull(),
    expires: timestamp('expires', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.identifier, table.token] }),
  ],
);

// ---------------------------------------------------------------------------
// Reputation Logs Table (Audit trail of contributor score changes)
// ---------------------------------------------------------------------------
export const reputationLogs = pgTable(
  'reputation_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: varchar('user_id', { length: 80 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    action: varchar('action', { length: 64 }).notNull(),
    points: integer('points').notNull(),
    resourceId: varchar('resource_id', { length: 64 }),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
);

// ---------------------------------------------------------------------------
// Upload Records Table (File uploads linked to users)
// ---------------------------------------------------------------------------
export const uploadRecords = pgTable(
  'upload_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    uploaderId: varchar('uploader_id', { length: 80 }).references(() => users.id, {
      onDelete: 'set null',
    }),
    objectKey: text('object_key').notNull(),
    originalFilename: varchar('original_filename', { length: 255 }).notNull(),
    contentType: varchar('content_type', { length: 127 }).notNull(),
    size: integer('size').notNull(),
    status: varchar('status', { length: 32 }).notNull().default('PENDING'),
    fileUrl: text('file_url').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [unique('upload_records_object_key_unique').on(table.objectKey)],
);

// ---------------------------------------------------------------------------
// Drizzle Relations
// ---------------------------------------------------------------------------
export const usersRelations = relations(users, ({ many }) => ({
  accounts: many(accounts),
  sessions: many(sessions),
  uploads: many(uploadRecords),
  reputationLogs: many(reputationLogs),
}));

export const accountsRelations = relations(accounts, ({ one }) => ({
  user: one(users, {
    fields: [accounts.userId],
    references: [users.id],
  }),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, {
    fields: [sessions.userId],
    references: [users.id],
  }),
}));

export const reputationLogsRelations = relations(reputationLogs, ({ one }) => ({
  user: one(users, {
    fields: [reputationLogs.userId],
    references: [users.id],
  }),
}));

export const uploadRecordsRelations = relations(uploadRecords, ({ one }) => ({
  uploader: one(users, {
    fields: [uploadRecords.uploaderId],
    references: [users.id],
  }),
}));

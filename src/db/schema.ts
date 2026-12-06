import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  integer,
  index,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const userRoleEnum = pgEnum('user_role', [
  'student',
  'contributor',
  'moderator',
  'admin',
]);

export const users = pgTable(
  'users',
  {
    id: varchar('id', { length: 80 }).primaryKey(),
    name: varchar('name', { length: 255 }).notNull(),
    email: varchar('email', { length: 255 }).notNull(),
    emailVerified: timestamp('email_verified', { withTimezone: true }),
    image: text('image'),
    regNo: varchar('reg_no', { length: 20 }),
    department: varchar('department', { length: 120 }),
    role: userRoleEnum('role').notNull().default('student'),
    reputation: integer('reputation').notNull().default(0),
    isVerified: boolean('is_verified').notNull().default(false),
    disabled: boolean('disabled').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique('users_email_unique').on(table.email),
    unique('users_reg_no_unique').on(table.regNo),
  ],
);

export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: varchar('user_id', { length: 80 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 255 }).notNull(),
    provider: varchar('provider', { length: 255 }).notNull(),
    providerAccountId: varchar('provider_account_id', {
      length: 255,
    }).notNull(),
    refresh_token: text('refresh_token'),
    access_token: text('access_token'),
    expires_at: integer('expires_at'),
    token_type: varchar('token_type', { length: 255 }),
    scope: text('scope'),
    id_token: text('id_token'),
    session_state: text('session_state'),
  },
  (table) => [
    unique('accounts_provider_provider_account_id_unique').on(
      table.provider,
      table.providerAccountId,
    ),
  ],
);

export const sessions = pgTable(
  'sessions',
  {
    sessionToken: varchar('session_token', { length: 255 }).primaryKey(),
    userId: varchar('user_id', { length: 80 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expires: timestamp('expires', { withTimezone: true }).notNull(),
  },
);

export const verificationTokens = pgTable(
  'verification_tokens',
  {
    identifier: varchar('identifier', { length: 255 }).notNull(),
    token: varchar('token', { length: 255 }).notNull(),
    expires: timestamp('expires', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({
      name: 'verification_tokens_identifier_token_pk',
      columns: [table.identifier, table.token],
    }),
  ],
);

export const reputationLogs = pgTable('reputation_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: varchar('user_id', { length: 80 })
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  action: varchar('action', { length: 64 }).notNull(),
  points: integer('points').notNull(),
  resourceId: varchar('resource_id', { length: 64 }),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const resourceFiles = pgTable(
  'resource_files',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    uploaderId: varchar('uploader_id', { length: 80 })
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    objectKey: text('object_key').notNull(),
    contentType: varchar('content_type', { length: 127 }).notNull(),
    contentLength: integer('content_length').notNull(),
    status: varchar('status', { length: 32 }).notNull().default('DFT'),
    visibility: varchar('visibility', { length: 16 }).notNull().default('UNP'),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    currentVersion: integer('current_version').notNull().default(1),
    migrationAttention: boolean('migration_attention').notNull().default(false),
    legacyStatus: varchar('legacy_status', { length: 32 }),
    legacyVisibility: varchar('legacy_visibility', { length: 16 }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique('resource_files_object_key_unique').on(table.objectKey),
    check(
      'resource_files_content_length_check',
      sql`${table.contentLength} > 0`,
    ),
    check(
      'resource_files_status_check',
      sql`${table.status} IN ('DFT', 'PND', 'APR', 'REJ', 'CHG', 'WDR', 'ARC', 'DEL')`,
    ),
    check(
      'resource_files_visibility_check',
      sql`${table.visibility} IN ('UNP', 'PUB')`,
    ),
    check(
      'resource_files_publication_state_check',
      sql`(${table.status} IN ('APR', 'ARC') AND ${table.visibility} = 'PUB') OR (${table.status} IN ('DFT', 'PND', 'REJ', 'CHG', 'WDR', 'DEL') AND ${table.visibility} = 'UNP')`,
    ),
    check(
      'resource_files_current_version_check',
      sql`${table.currentVersion} > 0`,
    ),
  ],
);

export const resourceFileVersions = pgTable(
  'resource_file_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    resourceId: uuid('resource_id')
      .notNull()
      .references(() => resourceFiles.id, { onDelete: 'restrict' }),
    version: integer('version').notNull(),
    objectKey: text('object_key').notNull(),
    contentType: varchar('content_type', { length: 127 }).notNull(),
    contentLength: integer('content_length').notNull(),
    createdBy: varchar('created_by', { length: 80 })
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique('resource_file_versions_resource_version_unique').on(
      table.resourceId,
      table.version,
    ),
    unique('resource_file_versions_object_key_unique').on(table.objectKey),
    check('resource_file_versions_version_check', sql`${table.version} > 0`),
    check(
      'resource_file_versions_content_length_check',
      sql`${table.contentLength} > 0`,
    ),
  ],
);

export const resourceReviewAssignments = pgTable(
  'resource_review_assignments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    resourceId: uuid('resource_id')
      .notNull()
      .references(() => resourceFiles.id, { onDelete: 'restrict' }),
    reviewerId: varchar('reviewer_id', { length: 80 })
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    assignedById: varchar('assigned_by_id', { length: 80 }).references(
      () => users.id,
      { onDelete: 'set null' },
    ),
    source: varchar('source', { length: 32 }).notNull(),
    invitationStatus: varchar('invitation_status', { length: 16 })
      .notNull()
      .default('NONE'),
    assignmentStatus: varchar('assignment_status', { length: 16 })
      .notNull()
      .default('ACTIVE'),
    resourceVersion: integer('resource_version').notNull(),
    invitedAt: timestamp('invited_at', { withTimezone: true }),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('resource_review_one_active_assignment')
      .on(table.resourceId)
      .where(sql`${table.assignmentStatus} = 'ACTIVE'`),
    index('resource_review_reviewer_status_idx').on(
      table.reviewerId,
      table.assignmentStatus,
      table.invitationStatus,
    ),
    check(
      'resource_review_source_check',
      sql`${table.source} IN ('SELF_CLAIM', 'DIRECT', 'INVITATION', 'OWNER_REQUEST')`,
    ),
    check(
      'resource_review_invitation_status_check',
      sql`${table.invitationStatus} IN ('NONE', 'REQUESTED', 'PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'REVOKED')`,
    ),
    check(
      'resource_review_assignment_status_check',
      sql`${table.assignmentStatus} IN ('ACTIVE', 'CLOSED', 'REVOKED', 'DECLINED')`,
    ),
    check(
      'resource_review_version_check',
      sql`${table.resourceVersion} > 0`,
    ),
  ],
);

export const resourceReviewEvents = pgTable(
  'resource_review_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    resourceId: uuid('resource_id')
      .notNull()
      .references(() => resourceFiles.id, { onDelete: 'restrict' }),
    assignmentId: uuid('assignment_id').references(
      () => resourceReviewAssignments.id,
      { onDelete: 'set null' },
    ),
    actorId: varchar('actor_id', { length: 80 }).references(() => users.id, {
      onDelete: 'set null',
    }),
    targetUserId: varchar('target_user_id', { length: 80 }).references(
      () => users.id,
      { onDelete: 'set null' },
    ),
    eventType: varchar('event_type', { length: 32 }).notNull(),
    fromStatus: varchar('from_status', { length: 32 }),
    toStatus: varchar('to_status', { length: 32 }),
    resourceVersion: integer('resource_version').notNull(),
    comment: text('comment'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('resource_review_events_resource_created_idx').on(
      table.resourceId,
      table.createdAt,
    ),
    check(
      'resource_review_events_type_check',
      sql`${table.eventType} IN ('CLAIMED', 'ASSIGNED', 'INVITED', 'REQUESTED', 'ACCEPTED', 'DECLINED', 'REVOKED', 'REASSIGNED', 'APPROVED', 'REJECTED', 'CHANGES_REQUESTED', 'COMMENTED', 'SUBMITTED', 'WITHDRAWN', 'WITHDRAWAL_REQUESTED', 'ARCHIVED', 'DELETED', 'RESTORED', 'FLAGGED', 'REPORTED', 'REPORT_RESOLVED', 'FILE_REPLACED', 'METADATA_EDITED')`,
    ),
    check(
      'resource_review_events_version_check',
      sql`${table.resourceVersion} > 0`,
    ),
  ],
);

export const resourceReports = pgTable(
  'resource_reports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    resourceId: uuid('resource_id')
      .notNull()
      .references(() => resourceFiles.id, { onDelete: 'restrict' }),
    reporterUserId: varchar('reporter_user_id', { length: 80 }).references(
      () => users.id,
      {
        onDelete: 'restrict',
      },
    ),
    reporterGuestId: text('reporter_guest_id'),
    reason: varchar('reason', { length: 32 }).notNull(),
    notes: text('notes').notNull(),
    status: varchar('status', { length: 16 }).notNull().default('OPEN'),
    resolvedById: varchar('resolved_by_id', { length: 80 }).references(
      () => users.id,
      {
        onDelete: 'set null',
      },
    ),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('resource_reports_status_created_idx').on(
      table.status,
      table.createdAt,
    ),
    check(
      'resource_reports_reason_check',
      sql`${table.reason} IN ('INCORRECT_CONTENT', 'DUPLICATE', 'INAPPROPRIATE', 'WRONG_TAGGING')`,
    ),
    check(
      'resource_reports_status_check',
      sql`${table.status} IN ('OPEN', 'RESOLVED')`,
    ),
    check(
      'resource_reports_reporter_check',
      sql`(${table.reporterUserId} IS NOT NULL AND ${table.reporterGuestId} IS NULL) OR (${table.reporterUserId} IS NULL AND ${table.reporterGuestId} IS NOT NULL)`,
    ),
  ],
);

export const resourceCatalog = pgTable(
  'resource_catalog',
  {
    resourceId: uuid('resource_id')
      .primaryKey()
      .references(() => resourceFiles.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 255 }).notNull(),
    description: text('description'),
    subjectId: varchar('subject_id', { length: 80 }).notNull(),
    subjectCode: varchar('subject_code', { length: 32 }).notNull(),
    subjectName: varchar('subject_name', { length: 255 }).notNull(),
    moduleNumber: integer('module_number').notNull(),
    resourceType: varchar('resource_type', { length: 32 }).notNull(),
    academicYear: varchar('academic_year', { length: 120 }),
    slot: varchar('slot', { length: 80 }),
  },
  (table) => [
    check(
      'resource_catalog_module_number_check',
      sql`${table.moduleNumber} BETWEEN 1 AND 5`,
    ),
  ],
);

export const usersRelations = relations(users, ({ many }) => ({
  accounts: many(accounts),
  sessions: many(sessions),
  uploads: many(resourceFiles),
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

export const resourceFilesRelations = relations(
  resourceFiles,
  ({ one, many }) => ({
    uploader: one(users, {
      fields: [resourceFiles.uploaderId],
      references: [users.id],
    }),
    catalog: one(resourceCatalog, {
      fields: [resourceFiles.id],
      references: [resourceCatalog.resourceId],
    }),
    versions: many(resourceFileVersions),
    reviewAssignments: many(resourceReviewAssignments),
    reviewEvents: many(resourceReviewEvents),
  }),
);

export const resourceCatalogRelations = relations(
  resourceCatalog,
  ({ one }) => ({
    resource: one(resourceFiles, {
      fields: [resourceCatalog.resourceId],
      references: [resourceFiles.id],
    }),
  }),
);

export const resourceFileVersionsRelations = relations(
  resourceFileVersions,
  ({ one }) => ({
    resource: one(resourceFiles, {
      fields: [resourceFileVersions.resourceId],
      references: [resourceFiles.id],
    }),
    creator: one(users, {
      fields: [resourceFileVersions.createdBy],
      references: [users.id],
    }),
  }),
);

export const resourceReviewAssignmentsRelations = relations(
  resourceReviewAssignments,
  ({ one, many }) => ({
    resource: one(resourceFiles, {
      fields: [resourceReviewAssignments.resourceId],
      references: [resourceFiles.id],
    }),
    reviewer: one(users, {
      fields: [resourceReviewAssignments.reviewerId],
      references: [users.id],
    }),
    assignedBy: one(users, {
      fields: [resourceReviewAssignments.assignedById],
      references: [users.id],
    }),
    events: many(resourceReviewEvents),
  }),
);

export const resourceReviewEventsRelations = relations(
  resourceReviewEvents,
  ({ one }) => ({
    resource: one(resourceFiles, {
      fields: [resourceReviewEvents.resourceId],
      references: [resourceFiles.id],
    }),
    assignment: one(resourceReviewAssignments, {
      fields: [resourceReviewEvents.assignmentId],
      references: [resourceReviewAssignments.id],
    }),
    actor: one(users, {
      fields: [resourceReviewEvents.actorId],
      references: [users.id],
    }),
    targetUser: one(users, {
      fields: [resourceReviewEvents.targetUserId],
      references: [users.id],
    }),
  }),
);

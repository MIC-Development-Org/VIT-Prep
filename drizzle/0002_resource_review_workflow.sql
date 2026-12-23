ALTER TABLE "resource_files"
  ADD COLUMN "current_version" integer DEFAULT 1 NOT NULL,
  ADD COLUMN "migration_attention" boolean DEFAULT false NOT NULL,
  ADD COLUMN "legacy_status" varchar(32),
  ADD COLUMN "legacy_visibility" varchar(16);

UPDATE "resource_files"
SET
  "legacy_status" = "status",
  "legacy_visibility" = "visibility";

ALTER TABLE "resource_files"
  DROP CONSTRAINT "resource_files_status_check",
  DROP CONSTRAINT "resource_files_visibility_check";

UPDATE "resource_files"
SET
  "status" = CASE
    WHEN "deleted_at" IS NOT NULL THEN 'DEL'
    WHEN "status" = 'PENDING' THEN 'PND'
    WHEN "status" = 'APPROVED' AND "visibility" = 'PUBLIC' THEN 'APR'
    WHEN "status" = 'APPROVED' AND "visibility" = 'PRIVATE' THEN 'DFT'
    WHEN "status" = 'CHANGES_REQUESTED' THEN 'CHG'
    WHEN "status" = 'REJECTED' THEN 'REJ'
    ELSE 'DFT'
  END,
  "visibility" = CASE
    WHEN "deleted_at" IS NULL
      AND "status" = 'APPROVED'
      AND "visibility" = 'PUBLIC'
      THEN 'PUB'
    ELSE 'UNP'
  END,
  "migration_attention" = (
    "deleted_at" IS NULL
    AND "status" = 'APPROVED'
    AND "visibility" = 'PRIVATE'
  );

ALTER TABLE "resource_files"
  ALTER COLUMN "status" SET DEFAULT 'DFT',
  ALTER COLUMN "visibility" SET DEFAULT 'UNP',
  ADD CONSTRAINT "resource_files_status_check"
    CHECK ("status" IN ('DFT', 'PND', 'APR', 'REJ', 'CHG', 'WDR', 'ARC', 'DEL')),
  ADD CONSTRAINT "resource_files_visibility_check"
    CHECK ("visibility" IN ('UNP', 'PUB')),
  ADD CONSTRAINT "resource_files_publication_state_check"
    CHECK (
      ("status" IN ('APR', 'ARC') AND "visibility" = 'PUB')
      OR ("status" IN ('DFT', 'PND', 'REJ', 'CHG', 'WDR', 'DEL') AND "visibility" = 'UNP')
    ),
  ADD CONSTRAINT "resource_files_current_version_check"
    CHECK ("current_version" > 0);

CREATE TABLE "resource_file_versions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "resource_id" uuid NOT NULL,
  "version" integer NOT NULL,
  "object_key" text NOT NULL,
  "content_type" varchar(127) NOT NULL,
  "content_length" integer NOT NULL,
  "created_by" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "resource_file_versions_resource_version_unique"
    UNIQUE ("resource_id", "version"),
  CONSTRAINT "resource_file_versions_object_key_unique"
    UNIQUE ("object_key"),
  CONSTRAINT "resource_file_versions_version_check"
    CHECK ("version" > 0),
  CONSTRAINT "resource_file_versions_content_length_check"
    CHECK ("content_length" > 0),
  CONSTRAINT "resource_file_versions_resource_id_resource_files_id_fk"
    FOREIGN KEY ("resource_id") REFERENCES "resource_files"("id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT "resource_file_versions_created_by_user_id_fk"
    FOREIGN KEY ("created_by") REFERENCES "user"("id")
    ON DELETE RESTRICT ON UPDATE NO ACTION
);

CREATE TABLE "resource_review_assignments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "resource_id" uuid NOT NULL,
  "reviewer_id" text NOT NULL,
  "assigned_by_id" text,
  "source" varchar(32) NOT NULL,
  "invitation_status" varchar(16) DEFAULT 'NONE' NOT NULL,
  "assignment_status" varchar(16) DEFAULT 'ACTIVE' NOT NULL,
  "resource_version" integer NOT NULL,
  "invited_at" timestamp with time zone,
  "accepted_at" timestamp with time zone,
  "closed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "resource_review_source_check"
    CHECK ("source" IN ('SELF_CLAIM', 'DIRECT', 'INVITATION', 'OWNER_REQUEST')),
  CONSTRAINT "resource_review_invitation_status_check"
    CHECK ("invitation_status" IN ('NONE', 'REQUESTED', 'PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'REVOKED')),
  CONSTRAINT "resource_review_assignment_status_check"
    CHECK ("assignment_status" IN ('ACTIVE', 'CLOSED', 'REVOKED', 'DECLINED')),
  CONSTRAINT "resource_review_version_check"
    CHECK ("resource_version" > 0),
  CONSTRAINT "resource_review_assignments_resource_id_resource_files_id_fk"
    FOREIGN KEY ("resource_id") REFERENCES "resource_files"("id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT "resource_review_assignments_reviewer_id_user_id_fk"
    FOREIGN KEY ("reviewer_id") REFERENCES "user"("id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT "resource_review_assignments_assigned_by_id_user_id_fk"
    FOREIGN KEY ("assigned_by_id") REFERENCES "user"("id")
    ON DELETE SET NULL ON UPDATE NO ACTION
);

CREATE UNIQUE INDEX "resource_review_one_active_assignment"
  ON "resource_review_assignments" ("resource_id")
  WHERE "assignment_status" = 'ACTIVE';

CREATE INDEX "resource_review_reviewer_status_idx"
  ON "resource_review_assignments"
    ("reviewer_id", "assignment_status", "invitation_status");

CREATE TABLE "resource_review_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "resource_id" uuid NOT NULL,
  "assignment_id" uuid,
  "actor_id" text,
  "target_user_id" text,
  "event_type" varchar(32) NOT NULL,
  "from_status" varchar(32),
  "to_status" varchar(32),
  "resource_version" integer NOT NULL,
  "comment" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "resource_review_events_type_check"
    CHECK ("event_type" IN ('CLAIMED', 'ASSIGNED', 'INVITED', 'REQUESTED', 'ACCEPTED', 'DECLINED', 'REVOKED', 'REASSIGNED', 'APPROVED', 'REJECTED', 'CHANGES_REQUESTED', 'COMMENTED', 'SUBMITTED', 'WITHDRAWN', 'WITHDRAWAL_REQUESTED', 'ARCHIVED', 'DELETED', 'RESTORED', 'FLAGGED', 'REPORTED', 'REPORT_RESOLVED', 'FILE_REPLACED', 'METADATA_EDITED')),
  CONSTRAINT "resource_review_events_version_check"
    CHECK ("resource_version" > 0),
  CONSTRAINT "resource_review_events_resource_id_resource_files_id_fk"
    FOREIGN KEY ("resource_id") REFERENCES "resource_files"("id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT "resource_review_events_assignment_id_resource_review_assignments_id_fk"
    FOREIGN KEY ("assignment_id") REFERENCES "resource_review_assignments"("id")
    ON DELETE SET NULL ON UPDATE NO ACTION,
  CONSTRAINT "resource_review_events_actor_id_user_id_fk"
    FOREIGN KEY ("actor_id") REFERENCES "user"("id")
    ON DELETE SET NULL ON UPDATE NO ACTION,
  CONSTRAINT "resource_review_events_target_user_id_user_id_fk"
    FOREIGN KEY ("target_user_id") REFERENCES "user"("id")
    ON DELETE SET NULL ON UPDATE NO ACTION
);

CREATE INDEX "resource_review_events_resource_created_idx"
  ON "resource_review_events" ("resource_id", "created_at");

CREATE TABLE "resource_reports" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "resource_id" uuid NOT NULL,
  "reporter_user_id" text,
  "reporter_guest_id" text,
  "reason" varchar(32) NOT NULL,
  "notes" text NOT NULL,
  "status" varchar(16) DEFAULT 'OPEN' NOT NULL,
  "resolved_by_id" text,
  "resolved_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "resource_reports_reason_check"
    CHECK ("reason" IN ('INCORRECT_CONTENT', 'DUPLICATE', 'INAPPROPRIATE', 'WRONG_TAGGING')),
  CONSTRAINT "resource_reports_status_check"
    CHECK ("status" IN ('OPEN', 'RESOLVED')),
  CONSTRAINT "resource_reports_reporter_check"
    CHECK (
      ("reporter_user_id" IS NOT NULL AND "reporter_guest_id" IS NULL)
      OR ("reporter_user_id" IS NULL AND "reporter_guest_id" IS NOT NULL)
    ),
  CONSTRAINT "resource_reports_resource_id_resource_files_id_fk"
    FOREIGN KEY ("resource_id") REFERENCES "resource_files"("id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT "resource_reports_reporter_user_id_user_id_fk"
    FOREIGN KEY ("reporter_user_id") REFERENCES "user"("id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT "resource_reports_resolved_by_id_user_id_fk"
    FOREIGN KEY ("resolved_by_id") REFERENCES "user"("id")
    ON DELETE SET NULL ON UPDATE NO ACTION
);

CREATE INDEX "resource_reports_status_created_idx"
  ON "resource_reports" ("status", "created_at");

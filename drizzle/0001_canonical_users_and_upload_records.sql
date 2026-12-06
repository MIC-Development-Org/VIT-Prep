CREATE TYPE "public"."user_role" AS ENUM ('student', 'contributor', 'moderator', 'admin');
--> statement-breakpoint

ALTER TABLE "account" DROP CONSTRAINT "account_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "session" DROP CONSTRAINT "session_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "resource_files" DROP CONSTRAINT "resource_files_uploader_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "user" DROP CONSTRAINT "user_role_check";
--> statement-breakpoint
ALTER TABLE "user" RENAME TO "users";
--> statement-breakpoint

UPDATE "users"
SET "name" = COALESCE(NULLIF(BTRIM("name"), ''), "email")
WHERE "name" IS NULL OR BTRIM("name") = '';
--> statement-breakpoint

ALTER TABLE "users" ALTER COLUMN "id" TYPE varchar(80) USING "id"::varchar(80);
--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "name" TYPE varchar(255) USING "name"::varchar(255);
--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "name" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "email" TYPE varchar(255) USING "email"::varchar(255);
--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "role" DROP DEFAULT;
--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "role" TYPE "user_role" USING "role"::"user_role";
--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'student';
--> statement-breakpoint
ALTER TABLE "users" RENAME CONSTRAINT "user_pkey" TO "users_pkey";
--> statement-breakpoint
ALTER TABLE "users" RENAME CONSTRAINT "user_email_unique" TO "users_email_unique";
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "reg_no" varchar(20);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "department" varchar(120);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "reputation" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "is_verified" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_reg_no_unique" UNIQUE ("reg_no");
--> statement-breakpoint

ALTER TABLE "account" RENAME TO "accounts";
--> statement-breakpoint
ALTER TABLE "accounts" DROP CONSTRAINT "account_provider_provider_account_id_pk";
--> statement-breakpoint
ALTER TABLE "accounts" ALTER COLUMN "user_id" TYPE varchar(80) USING "user_id"::varchar(80);
--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "id" uuid DEFAULT gen_random_uuid() NOT NULL;
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_pkey" PRIMARY KEY ("id");
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_provider_provider_account_id_unique"
  UNIQUE ("provider", "provider_account_id");
--> statement-breakpoint
ALTER TABLE "accounts" ALTER COLUMN "session_state" TYPE text
  USING "session_state"::text;
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_users_id_fk"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;
--> statement-breakpoint

ALTER TABLE "session" RENAME TO "sessions";
--> statement-breakpoint
ALTER TABLE "sessions" DROP CONSTRAINT "session_pkey";
--> statement-breakpoint
ALTER TABLE "sessions" ALTER COLUMN "user_id" TYPE varchar(80) USING "user_id"::varchar(80);
--> statement-breakpoint
ALTER TABLE "sessions" ALTER COLUMN "session_token" TYPE varchar(255)
  USING "session_token"::varchar(255);
--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "id" uuid DEFAULT gen_random_uuid() NOT NULL;
--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_pkey" PRIMARY KEY ("id");
--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_session_token_unique" UNIQUE ("session_token");
--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;
--> statement-breakpoint

ALTER TABLE "verification_token" RENAME TO "verification_tokens";
--> statement-breakpoint
ALTER TABLE "verification_tokens" ALTER COLUMN "identifier" TYPE varchar(255)
  USING "identifier"::varchar(255);
--> statement-breakpoint
ALTER TABLE "verification_tokens" ALTER COLUMN "token" TYPE varchar(255)
  USING "token"::varchar(255);
--> statement-breakpoint
ALTER TABLE "verification_tokens"
  RENAME CONSTRAINT "verification_token_identifier_token_pk"
  TO "verification_tokens_identifier_token_pk";
--> statement-breakpoint

CREATE TABLE "reputation_logs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" varchar(80) NOT NULL,
  "action" varchar(64) NOT NULL,
  "points" integer NOT NULL,
  "resource_id" varchar(64),
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "reputation_logs_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "upload_records" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "uploader_id" varchar(80),
  "object_key" text NOT NULL,
  "original_filename" varchar(255) NOT NULL,
  "content_type" varchar(127) NOT NULL,
  "size" integer NOT NULL,
  "status" varchar(32) DEFAULT 'PENDING' NOT NULL,
  "file_url" text NOT NULL,
  "visibility" varchar(16) DEFAULT 'PRIVATE' NOT NULL,
  "deleted_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "upload_records_object_key_unique" UNIQUE ("object_key"),
  CONSTRAINT "upload_records_size_check" CHECK ("size" > 0),
  CONSTRAINT "upload_records_visibility_check"
    CHECK ("visibility" IN ('PUBLIC', 'PRIVATE')),
  CONSTRAINT "upload_records_uploader_id_users_id_fk"
    FOREIGN KEY ("uploader_id") REFERENCES "users"("id") ON DELETE SET NULL
);
--> statement-breakpoint

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'upload_records'
      AND column_name = 'visibility'
  ) THEN
    ALTER TABLE "upload_records"
      ADD COLUMN "visibility" varchar(16) DEFAULT 'PRIVATE' NOT NULL;
    UPDATE "upload_records"
      SET "visibility" = 'PUBLIC'
      WHERE "status" = 'APPROVED';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'upload_records'
      AND column_name = 'deleted_at'
  ) THEN
    ALTER TABLE "upload_records" ADD COLUMN "deleted_at" timestamp with time zone;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = '"public"."upload_records"'::regclass
      AND conname = 'upload_records_visibility_check'
  ) THEN
    ALTER TABLE "upload_records"
      ADD CONSTRAINT "upload_records_visibility_check"
      CHECK ("visibility" IN ('PUBLIC', 'PRIVATE'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = '"public"."upload_records"'::regclass
      AND conname = 'upload_records_size_check'
  ) THEN
    ALTER TABLE "upload_records"
      ADD CONSTRAINT "upload_records_size_check" CHECK ("size" > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = '"public"."upload_records"'::regclass
      AND conname = 'upload_records_uploader_id_users_id_fk'
  ) THEN
    ALTER TABLE "upload_records"
      ADD CONSTRAINT "upload_records_uploader_id_users_id_fk"
      FOREIGN KEY ("uploader_id") REFERENCES "users"("id") ON DELETE SET NULL;
  END IF;
END
$$;
--> statement-breakpoint

ALTER TABLE "upload_records" ALTER COLUMN "uploader_id" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "resource_files" ALTER COLUMN "uploader_id" TYPE varchar(80)
  USING "uploader_id"::varchar(80);
--> statement-breakpoint

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "resource_files" AS resource
    JOIN "upload_records" AS upload
      ON upload."object_key" = resource."object_key"
      OR upload."id" = resource."id"
  ) THEN
    RAISE EXCEPTION
      'resource_files overlaps upload_records; reconcile matching records before migrating';
  END IF;
END
$$;
--> statement-breakpoint

INSERT INTO "upload_records" (
  "id",
  "uploader_id",
  "object_key",
  "original_filename",
  "content_type",
  "size",
  "status",
  "file_url",
  "visibility",
  "deleted_at",
  "created_at"
)
SELECT
  resource."id",
  resource."uploader_id",
  resource."object_key",
  regexp_replace(resource."object_key", '^.*/', ''),
  resource."content_type",
  resource."content_length",
  resource."status",
  '/api/upload/download/' || resource."id"::text,
  resource."visibility",
  resource."deleted_at",
  resource."created_at"
FROM "resource_files" AS resource;
--> statement-breakpoint

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "resource_files" AS resource
    LEFT JOIN "upload_records" AS upload ON upload."id" = resource."id"
    WHERE upload."id" IS NULL
  ) THEN
    RAISE EXCEPTION 'Some resource_files rows were not migrated to upload_records';
  END IF;
END
$$;
--> statement-breakpoint

DROP TABLE "resource_files";

DO $$
DECLARE
  foreign_key record;
BEGIN
  IF to_regclass('public.accounts') IS NULL THEN
    IF to_regclass('public.account') IS NULL THEN
      RAISE EXCEPTION 'Neither public.accounts nor public.account exists';
    END IF;
    ALTER TABLE public.account RENAME TO accounts;
  ELSIF to_regclass('public.account') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.account) THEN
      RAISE EXCEPTION
        'public.account contains rows; explicitly reconcile OAuth links before migrating';
    END IF;
    DROP TABLE public.account;
  END IF;

  IF to_regclass('public.sessions') IS NULL THEN
    IF to_regclass('public.session') IS NULL THEN
      RAISE EXCEPTION 'Neither public.sessions nor public.session exists';
    END IF;
    ALTER TABLE public.session RENAME TO sessions;
  ELSIF to_regclass('public.session') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.session) THEN
      RAISE EXCEPTION
        'public.session contains rows; explicitly reconcile sessions before migrating';
    END IF;
    DROP TABLE public.session;
  END IF;

  IF to_regclass('public.verification_tokens') IS NULL THEN
    IF to_regclass('public.verification_token') IS NULL THEN
      RAISE EXCEPTION
        'Neither public.verification_tokens nor public.verification_token exists';
    END IF;
    ALTER TABLE public.verification_token RENAME TO verification_tokens;
  ELSIF to_regclass('public.verification_token') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.verification_token) THEN
      RAISE EXCEPTION
        'public.verification_token contains rows; explicitly reconcile tokens before migrating';
    END IF;
    DROP TABLE public.verification_token;
  END IF;

  IF to_regclass('public.users') IS NULL THEN
    IF to_regclass('public."user"') IS NULL THEN
      RAISE EXCEPTION 'Neither public.users nor public.user exists';
    END IF;
    ALTER TABLE public."user" RENAME TO users;
  ELSIF to_regclass('public."user"') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public."user") THEN
      RAISE EXCEPTION
        'public.user contains rows; reconcile by stable user ID before migrating; email matching is not permitted';
    END IF;

    FOR foreign_key IN
      SELECT n.nspname, rel.relname, c.conname
      FROM pg_constraint c
      JOIN pg_class rel ON rel.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = rel.relnamespace
      WHERE c.contype = 'f'
        AND c.confrelid = 'public."user"'::regclass
    LOOP
      IF foreign_key.nspname <> 'public'
        OR foreign_key.relname NOT IN (
          'resource_files',
          'resource_file_versions',
          'resource_review_assignments',
          'resource_review_events',
          'resource_reports'
        )
      THEN
        RAISE EXCEPTION
          'Unexpected foreign key to public.user on %.%; reconcile it before migrating',
          foreign_key.nspname,
          foreign_key.relname;
      END IF;

      EXECUTE format(
        'ALTER TABLE %I.%I DROP CONSTRAINT %I',
        foreign_key.nspname,
        foreign_key.relname,
        foreign_key.conname
      );
    END LOOP;

    DROP TABLE public."user";
  END IF;
END
$$;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS public.reputation_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  user_id varchar(80) NOT NULL,
  action varchar(64) NOT NULL,
  points integer NOT NULL,
  resource_id varchar(64),
  notes text,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.users
    WHERE length(id) > 80
      OR length(email) > 255
      OR length(name) > 255
  ) THEN
    RAISE EXCEPTION
      'Existing user IDs, names, or emails exceed the canonical users column widths';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.accounts
    WHERE length(type) > 255
      OR length(provider) > 255
      OR length(provider_account_id) > 255
      OR length(token_type) > 255
  ) OR EXISTS (
    SELECT 1 FROM public.sessions WHERE length(session_token) > 255
  ) OR EXISTS (
    SELECT 1
    FROM public.verification_tokens
    WHERE length(identifier) > 255 OR length(token) > 255
  ) THEN
    RAISE EXCEPTION
      'Existing Auth.js identifiers exceed the canonical column widths; no values were truncated';
  END IF;

  IF EXISTS (SELECT 1 FROM public.resource_files WHERE length(uploader_id) > 80)
    OR EXISTS (SELECT 1 FROM public.resource_file_versions WHERE length(created_by) > 80)
    OR EXISTS (SELECT 1 FROM public.resource_review_assignments WHERE length(reviewer_id) > 80)
    OR EXISTS (SELECT 1 FROM public.resource_review_assignments WHERE length(assigned_by_id) > 80)
    OR EXISTS (SELECT 1 FROM public.resource_review_events WHERE length(actor_id) > 80)
    OR EXISTS (SELECT 1 FROM public.resource_review_events WHERE length(target_user_id) > 80)
    OR EXISTS (SELECT 1 FROM public.resource_reports WHERE length(reporter_user_id) > 80)
    OR EXISTS (SELECT 1 FROM public.resource_reports WHERE length(resolved_by_id) > 80)
    OR EXISTS (SELECT 1 FROM public.reputation_logs WHERE length(user_id) > 80)
  THEN
    RAISE EXCEPTION
      'Existing user references exceed users.id width; no identifiers were truncated';
  END IF;

  IF to_regclass('public.upload_records') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.upload_records
      WHERE length(uploader_id) > 80
    )
  THEN
    RAISE EXCEPTION
      'Existing upload owner IDs exceed users.id width; no identifiers were truncated';
  END IF;
END
$$;
--> statement-breakpoint

UPDATE public.users
SET name = email
WHERE name IS NULL OR btrim(name) = '';
--> statement-breakpoint

ALTER TABLE public.users
  DROP CONSTRAINT IF EXISTS user_role_check,
  DROP CONSTRAINT IF EXISTS users_role_check;
--> statement-breakpoint

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'user_role'
  ) THEN
    CREATE TYPE public.user_role AS ENUM (
      'student',
      'contributor',
      'moderator',
      'admin'
    );
  END IF;
END
$$;
--> statement-breakpoint

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'users'
      AND column_name = 'role'
      AND udt_name <> 'user_role'
  ) THEN
    ALTER TABLE public.users ALTER COLUMN role DROP DEFAULT;
    ALTER TABLE public.users
      ALTER COLUMN role TYPE public.user_role
      USING role::text::public.user_role;
    ALTER TABLE public.users ALTER COLUMN role SET DEFAULT 'student';
  END IF;
END
$$;
--> statement-breakpoint

ALTER TABLE public.users
  ALTER COLUMN id TYPE varchar(80) USING id::varchar(80),
  ALTER COLUMN name TYPE varchar(255) USING name::varchar(255),
  ALTER COLUMN name SET NOT NULL,
  ALTER COLUMN email TYPE varchar(255) USING email::varchar(255),
  ADD COLUMN IF NOT EXISTS reg_no varchar(20),
  ADD COLUMN IF NOT EXISTS department varchar(120),
  ADD COLUMN IF NOT EXISTS reputation integer DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS is_verified boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS disabled boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL,
  ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.users'::regclass AND conname = 'user_pkey'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.users'::regclass AND conname = 'users_pkey'
  ) THEN
    ALTER TABLE public.users RENAME CONSTRAINT user_pkey TO users_pkey;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.users'::regclass AND conname = 'user_email_unique'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.users'::regclass AND conname = 'users_email_unique'
  ) THEN
    ALTER TABLE public.users
      RENAME CONSTRAINT user_email_unique TO users_email_unique;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.users'::regclass
      AND conname = 'users_email_unique'
  ) THEN
    ALTER TABLE public.users
      ADD CONSTRAINT users_email_unique UNIQUE (email);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.users'::regclass
      AND conname = 'users_reg_no_unique'
  ) THEN
    ALTER TABLE public.users
      ADD CONSTRAINT users_reg_no_unique UNIQUE (reg_no);
  END IF;
END
$$;
--> statement-breakpoint

DO $$
DECLARE
  foreign_key record;
BEGIN
  FOR foreign_key IN
    SELECT n.nspname, rel.relname, c.conname
    FROM pg_constraint c
    JOIN pg_class rel ON rel.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = rel.relnamespace
    WHERE c.contype = 'f'
      AND c.confrelid = 'public.users'::regclass
  LOOP
    IF foreign_key.nspname <> 'public'
      OR foreign_key.relname NOT IN (
        'accounts',
        'sessions',
        'resource_files',
        'resource_file_versions',
        'resource_review_assignments',
        'resource_review_events',
        'resource_reports',
        'reputation_logs',
        'upload_records'
      )
    THEN
      RAISE EXCEPTION
        'Unexpected foreign key to users on %.%; reconcile it before migrating',
        foreign_key.nspname,
        foreign_key.relname;
    END IF;

    EXECUTE format(
      'ALTER TABLE %I.%I DROP CONSTRAINT %I',
      foreign_key.nspname,
      foreign_key.relname,
      foreign_key.conname
    );
  END LOOP;
END
$$;
--> statement-breakpoint

ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS id uuid;
--> statement-breakpoint
UPDATE public.accounts SET id = gen_random_uuid() WHERE id IS NULL;
--> statement-breakpoint
ALTER TABLE public.accounts
  ALTER COLUMN id SET DEFAULT gen_random_uuid(),
  ALTER COLUMN id SET NOT NULL,
  ALTER COLUMN user_id TYPE varchar(80) USING user_id::varchar(80),
  ALTER COLUMN session_state TYPE text USING session_state::text,
  DROP CONSTRAINT IF EXISTS account_provider_provider_account_id_pk;
--> statement-breakpoint

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.accounts'::regclass AND contype = 'p'
  ) THEN
    ALTER TABLE public.accounts
      ADD CONSTRAINT accounts_pkey PRIMARY KEY (id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.accounts'::regclass
      AND conname = 'accounts_provider_provider_account_id_unique'
  ) THEN
    ALTER TABLE public.accounts
      ADD CONSTRAINT accounts_provider_provider_account_id_unique
      UNIQUE (provider, provider_account_id);
  END IF;
END
$$;
--> statement-breakpoint

ALTER TABLE public.sessions
  ALTER COLUMN session_token TYPE varchar(255) USING session_token::varchar(255),
  ALTER COLUMN user_id TYPE varchar(80) USING user_id::varchar(80),
  DROP CONSTRAINT IF EXISTS session_pkey,
  DROP CONSTRAINT IF EXISTS sessions_pkey,
  DROP CONSTRAINT IF EXISTS sessions_session_token_unique;
--> statement-breakpoint
ALTER TABLE public.sessions
  ADD CONSTRAINT sessions_pkey PRIMARY KEY (session_token);
--> statement-breakpoint

ALTER TABLE public.verification_tokens
  ALTER COLUMN identifier TYPE varchar(255) USING identifier::varchar(255),
  ALTER COLUMN token TYPE varchar(255) USING token::varchar(255),
  DROP CONSTRAINT IF EXISTS verification_token_identifier_token_pk,
  DROP CONSTRAINT IF EXISTS verification_tokens_identifier_token_pk;
--> statement-breakpoint
ALTER TABLE public.verification_tokens
  ADD CONSTRAINT verification_tokens_identifier_token_pk
  PRIMARY KEY (identifier, token);
--> statement-breakpoint

ALTER TABLE public.resource_files
  ALTER COLUMN uploader_id TYPE varchar(80) USING uploader_id::varchar(80);
--> statement-breakpoint
ALTER TABLE public.resource_file_versions
  ALTER COLUMN created_by TYPE varchar(80) USING created_by::varchar(80);
--> statement-breakpoint
ALTER TABLE public.resource_review_assignments
  ALTER COLUMN reviewer_id TYPE varchar(80) USING reviewer_id::varchar(80),
  ALTER COLUMN assigned_by_id TYPE varchar(80) USING assigned_by_id::varchar(80);
--> statement-breakpoint
ALTER TABLE public.resource_review_events
  ALTER COLUMN actor_id TYPE varchar(80) USING actor_id::varchar(80),
  ALTER COLUMN target_user_id TYPE varchar(80) USING target_user_id::varchar(80);
--> statement-breakpoint
ALTER TABLE public.resource_reports
  ALTER COLUMN reporter_user_id TYPE varchar(80) USING reporter_user_id::varchar(80),
  ALTER COLUMN resolved_by_id TYPE varchar(80) USING resolved_by_id::varchar(80);
--> statement-breakpoint
ALTER TABLE public.reputation_logs
  ALTER COLUMN user_id TYPE varchar(80) USING user_id::varchar(80);
--> statement-breakpoint

ALTER TABLE public.accounts
  ADD CONSTRAINT accounts_user_id_users_id_fk
  FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE public.sessions
  ADD CONSTRAINT sessions_user_id_users_id_fk
  FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE public.resource_files
  ADD CONSTRAINT resource_files_uploader_id_users_id_fk
  FOREIGN KEY (uploader_id) REFERENCES public.users(id) ON DELETE RESTRICT;
--> statement-breakpoint
ALTER TABLE public.resource_file_versions
  ADD CONSTRAINT resource_file_versions_created_by_users_id_fk
  FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE RESTRICT;
--> statement-breakpoint
ALTER TABLE public.resource_review_assignments
  ADD CONSTRAINT resource_review_assignments_reviewer_id_users_id_fk
    FOREIGN KEY (reviewer_id) REFERENCES public.users(id) ON DELETE RESTRICT,
  ADD CONSTRAINT resource_review_assignments_assigned_by_id_users_id_fk
    FOREIGN KEY (assigned_by_id) REFERENCES public.users(id) ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE public.resource_review_events
  ADD CONSTRAINT resource_review_events_actor_id_users_id_fk
    FOREIGN KEY (actor_id) REFERENCES public.users(id) ON DELETE SET NULL,
  ADD CONSTRAINT resource_review_events_target_user_id_users_id_fk
    FOREIGN KEY (target_user_id) REFERENCES public.users(id) ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE public.resource_reports
  ADD CONSTRAINT resource_reports_reporter_user_id_users_id_fk
    FOREIGN KEY (reporter_user_id) REFERENCES public.users(id) ON DELETE RESTRICT,
  ADD CONSTRAINT resource_reports_resolved_by_id_users_id_fk
    FOREIGN KEY (resolved_by_id) REFERENCES public.users(id) ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE public.reputation_logs
  ADD CONSTRAINT reputation_logs_user_id_users_id_fk
  FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
--> statement-breakpoint

DO $$
BEGIN
  IF to_regclass('public.upload_records') IS NOT NULL THEN
    ALTER TABLE public.upload_records
      ALTER COLUMN uploader_id TYPE varchar(80) USING uploader_id::varchar(80);
    ALTER TABLE public.upload_records
      ADD CONSTRAINT upload_records_uploader_id_users_id_fk
      FOREIGN KEY (uploader_id) REFERENCES public.users(id) ON DELETE SET NULL;
  END IF;
END
$$;

CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text,
	"email" text NOT NULL,
	"email_verified" timestamp with time zone,
	"image" text,
	"role" varchar(20) DEFAULT 'student' NOT NULL,
	"disabled" boolean DEFAULT false NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email"),
	CONSTRAINT "user_role_check" CHECK ("role" IN ('student', 'contributor', 'moderator', 'admin'))
);

CREATE TABLE "account" (
	"user_id" text NOT NULL,
	"type" varchar(255) NOT NULL,
	"provider" varchar(255) NOT NULL,
	"provider_account_id" varchar(255) NOT NULL,
	"refresh_token" text,
	"access_token" text,
	"expires_at" integer,
	"token_type" varchar(255),
	"scope" text,
	"id_token" text,
	"session_state" varchar(255),
	CONSTRAINT "account_provider_provider_account_id_pk" PRIMARY KEY("provider", "provider_account_id")
);

CREATE TABLE "session" (
	"session_token" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"expires" timestamp with time zone NOT NULL
);

CREATE TABLE "verification_token" (
	"identifier" text NOT NULL,
	"token" text NOT NULL,
	"expires" timestamp with time zone NOT NULL,
	CONSTRAINT "verification_token_identifier_token_pk" PRIMARY KEY("identifier", "token")
);

CREATE TABLE "resource_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"uploader_id" text NOT NULL,
	"object_key" text NOT NULL,
	"content_type" varchar(127) NOT NULL,
	"content_length" integer NOT NULL,
	"status" varchar(32) DEFAULT 'PENDING' NOT NULL,
	"visibility" varchar(16) DEFAULT 'PRIVATE' NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "resource_files_object_key_unique" UNIQUE("object_key"),
	CONSTRAINT "resource_files_content_length_check" CHECK ("content_length" > 0),
	CONSTRAINT "resource_files_status_check" CHECK ("status" IN ('PENDING', 'APPROVED', 'CHANGES_REQUESTED', 'REJECTED')),
	CONSTRAINT "resource_files_visibility_check" CHECK ("visibility" IN ('PUBLIC', 'PRIVATE'))
);

ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE "resource_files" ADD CONSTRAINT "resource_files_uploader_id_user_id_fk" FOREIGN KEY ("uploader_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

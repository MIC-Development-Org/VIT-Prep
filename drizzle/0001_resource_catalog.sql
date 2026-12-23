CREATE TABLE "resource_catalog" (
	"resource_id" uuid PRIMARY KEY NOT NULL,
	"title" varchar(255) NOT NULL,
	"description" text,
	"subject_id" varchar(80) NOT NULL,
	"subject_code" varchar(32) NOT NULL,
	"subject_name" varchar(255) NOT NULL,
	"module_number" integer NOT NULL,
	"resource_type" varchar(32) NOT NULL,
	"academic_year" varchar(120),
	"slot" varchar(80),
	CONSTRAINT "resource_catalog_module_number_check" CHECK ("module_number" BETWEEN 1 AND 5),
	CONSTRAINT "resource_catalog_resource_id_resource_files_id_fk" FOREIGN KEY ("resource_id") REFERENCES "resource_files"("id") ON DELETE CASCADE
);

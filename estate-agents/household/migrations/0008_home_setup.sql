CREATE TABLE "estate"."files" (
	"id" text PRIMARY KEY NOT NULL,
	"household_id" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"record_type" text NOT NULL,
	"record_id" text NOT NULL,
	"name" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"storage_key" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "estate"."setup_answers" (
	"id" text PRIMARY KEY NOT NULL,
	"household_id" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"question" text NOT NULL,
	"answer" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "estate"."vendor_services" (
	"id" text PRIMARY KEY NOT NULL,
	"household_id" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"vendor_id" text NOT NULL,
	"description" text NOT NULL,
	"every" integer NOT NULL,
	"unit" text NOT NULL,
	"fee_cents" integer,
	"next_due" date,
	CONSTRAINT "vendor_services_every" CHECK ("estate"."vendor_services"."every" > 0)
);
--> statement-breakpoint
ALTER TABLE "estate"."assets" ADD COLUMN "installed_on_precision" text;--> statement-breakpoint
ALTER TABLE "estate"."renewals" ADD COLUMN "expires_on_precision" text;--> statement-breakpoint
ALTER TABLE "estate"."schedules" ADD COLUMN "next_due_precision" text;--> statement-breakpoint
ALTER TABLE "estate"."timeline" ADD COLUMN "happened_on_precision" text;--> statement-breakpoint
ALTER TABLE "estate"."files" ADD CONSTRAINT "files_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "estate"."households"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."setup_answers" ADD CONSTRAINT "setup_answers_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "estate"."households"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."vendor_services" ADD CONSTRAINT "vendor_services_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "estate"."households"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."vendor_services" ADD CONSTRAINT "vendor_services_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "estate"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "files_record" ON "estate"."files" USING btree ("household_id","record_id");--> statement-breakpoint
CREATE UNIQUE INDEX "setup_answers_once" ON "estate"."setup_answers" USING btree ("household_id","question");--> statement-breakpoint
CREATE INDEX "vendor_services_vendor" ON "estate"."vendor_services" USING btree ("household_id","vendor_id");
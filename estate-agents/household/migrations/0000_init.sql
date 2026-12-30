CREATE SCHEMA "estate";
--> statement-breakpoint
CREATE TABLE "estate"."assets" (
	"id" text PRIMARY KEY NOT NULL,
	"household_id" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"zone" text,
	"make" text,
	"model" text,
	"serial_number" text,
	"installed_on" date,
	"vendor_id" text,
	"specs" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "estate"."audit_log" (
	"id" text PRIMARY KEY NOT NULL,
	"household_id" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"actor" text NOT NULL,
	"action" text NOT NULL,
	"input" jsonb NOT NULL,
	"outcome" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "estate"."busy_times" (
	"id" text PRIMARY KEY NOT NULL,
	"household_id" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "estate"."households" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"time_zone" text NOT NULL,
	"intake_address" text NOT NULL,
	CONSTRAINT "households_intake_address_unique" UNIQUE("intake_address")
);
--> statement-breakpoint
CREATE TABLE "estate"."label_links" (
	"id" text PRIMARY KEY NOT NULL,
	"household_id" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"label_id" text NOT NULL,
	"record_type" text NOT NULL,
	"record_id" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "estate"."labels" (
	"id" text PRIMARY KEY NOT NULL,
	"household_id" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "estate"."members" (
	"id" text PRIMARY KEY NOT NULL,
	"household_id" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"user_id" text NOT NULL,
	"role" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "estate"."messages" (
	"id" text PRIMARY KEY NOT NULL,
	"household_id" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"direction" text NOT NULL,
	"address" text NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"vendor_id" text,
	"ticket_id" text,
	"status" text NOT NULL,
	"known_sender" boolean,
	"payment_warning" boolean DEFAULT false NOT NULL,
	"extracted" jsonb,
	"delivery_id" text,
	"reason" text,
	"decided_by" text,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "estate"."renewals" (
	"id" text PRIMARY KEY NOT NULL,
	"household_id" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"asset_id" text,
	"vendor_id" text,
	"expires_on" date NOT NULL
);
--> statement-breakpoint
CREATE TABLE "estate"."schedules" (
	"id" text PRIMARY KEY NOT NULL,
	"household_id" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"title" text NOT NULL,
	"asset_id" text,
	"rule" text NOT NULL,
	"days" integer,
	"lead_days" integer DEFAULT 14 NOT NULL,
	"next_due" date NOT NULL,
	CONSTRAINT "schedules_days" CHECK ("estate"."schedules"."rule" = 'yearly' or "estate"."schedules"."days" > 0)
);
--> statement-breakpoint
CREATE TABLE "estate"."tickets" (
	"id" text PRIMARY KEY NOT NULL,
	"household_id" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"title" text NOT NULL,
	"notes" text,
	"status" text DEFAULT 'new' NOT NULL,
	"priority" text DEFAULT 'normal' NOT NULL,
	"source" text NOT NULL,
	"asset_id" text,
	"vendor_id" text,
	"schedule_id" text,
	"due_on" date,
	"visit_start" timestamp with time zone,
	"visit_end" timestamp with time zone,
	"skip_reason" text,
	CONSTRAINT "tickets_skip_reason" CHECK ("estate"."tickets"."status" <> 'skipped' or "estate"."tickets"."skip_reason" is not null),
	CONSTRAINT "tickets_visit" CHECK ("estate"."tickets"."visit_end" > "estate"."tickets"."visit_start")
);
--> statement-breakpoint
CREATE TABLE "estate"."timeline" (
	"id" text PRIMARY KEY NOT NULL,
	"household_id" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"type" text NOT NULL,
	"happened_on" date NOT NULL,
	"note" text NOT NULL,
	"asset_id" text,
	"ticket_id" text,
	"vendor_id" text,
	"cost_cents" integer,
	"mileage" integer
);
--> statement-breakpoint
CREATE TABLE "estate"."vendors" (
	"id" text PRIMARY KEY NOT NULL,
	"household_id" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"name" text NOT NULL,
	"trade" text NOT NULL,
	"email" text,
	"notes" text
);
--> statement-breakpoint
ALTER TABLE "estate"."assets" ADD CONSTRAINT "assets_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "estate"."households"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."assets" ADD CONSTRAINT "assets_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "estate"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."audit_log" ADD CONSTRAINT "audit_log_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "estate"."households"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."busy_times" ADD CONSTRAINT "busy_times_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "estate"."households"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."label_links" ADD CONSTRAINT "label_links_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "estate"."households"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."label_links" ADD CONSTRAINT "label_links_label_id_labels_id_fk" FOREIGN KEY ("label_id") REFERENCES "estate"."labels"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."labels" ADD CONSTRAINT "labels_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "estate"."households"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."members" ADD CONSTRAINT "members_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "estate"."households"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."messages" ADD CONSTRAINT "messages_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "estate"."households"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."messages" ADD CONSTRAINT "messages_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "estate"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."messages" ADD CONSTRAINT "messages_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "estate"."tickets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."renewals" ADD CONSTRAINT "renewals_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "estate"."households"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."renewals" ADD CONSTRAINT "renewals_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "estate"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."renewals" ADD CONSTRAINT "renewals_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "estate"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."schedules" ADD CONSTRAINT "schedules_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "estate"."households"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."schedules" ADD CONSTRAINT "schedules_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "estate"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."tickets" ADD CONSTRAINT "tickets_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "estate"."households"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."tickets" ADD CONSTRAINT "tickets_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "estate"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."tickets" ADD CONSTRAINT "tickets_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "estate"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."tickets" ADD CONSTRAINT "tickets_schedule_id_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "estate"."schedules"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."timeline" ADD CONSTRAINT "timeline_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "estate"."households"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."timeline" ADD CONSTRAINT "timeline_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "estate"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."timeline" ADD CONSTRAINT "timeline_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "estate"."tickets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."timeline" ADD CONSTRAINT "timeline_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "estate"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."vendors" ADD CONSTRAINT "vendors_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "estate"."households"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assets_household" ON "estate"."assets" USING btree ("household_id");--> statement-breakpoint
CREATE UNIQUE INDEX "label_links_once" ON "estate"."label_links" USING btree ("label_id","record_type","record_id");--> statement-breakpoint
CREATE UNIQUE INDEX "labels_name" ON "estate"."labels" USING btree ("household_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "members_one_per_user" ON "estate"."members" USING btree ("household_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "messages_delivery" ON "estate"."messages" USING btree ("household_id","delivery_id");--> statement-breakpoint
CREATE INDEX "renewals_expiry" ON "estate"."renewals" USING btree ("household_id","expires_on");--> statement-breakpoint
CREATE INDEX "tickets_household" ON "estate"."tickets" USING btree ("household_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "tickets_one_open_per_schedule" ON "estate"."tickets" USING btree ("schedule_id") WHERE "estate"."tickets"."status" not in ('done','skipped');--> statement-breakpoint
CREATE INDEX "timeline_asset" ON "estate"."timeline" USING btree ("household_id","asset_id");--> statement-breakpoint
CREATE INDEX "vendors_household" ON "estate"."vendors" USING btree ("household_id");
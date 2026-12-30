CREATE TABLE "estate"."visit_events" (
	"id" text PRIMARY KEY NOT NULL,
	"household_id" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"ticket_id" text NOT NULL,
	"calendar" text NOT NULL,
	"event_id" text NOT NULL,
	"sent" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "estate"."visit_events" ADD CONSTRAINT "visit_events_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "estate"."households"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estate"."visit_events" ADD CONSTRAINT "visit_events_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "estate"."tickets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "visit_events_one_per_ticket" ON "estate"."visit_events" USING btree ("ticket_id");
ALTER TABLE "estate"."renewals" ALTER COLUMN "expires_on" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "estate"."assets" ADD COLUMN "vin" text;--> statement-breakpoint
ALTER TABLE "estate"."assets" ADD COLUMN "plate" text;--> statement-breakpoint
ALTER TABLE "estate"."assets" ADD COLUMN "year" integer;--> statement-breakpoint
ALTER TABLE "estate"."renewals" ADD COLUMN "expires_miles" integer;--> statement-breakpoint
ALTER TABLE "estate"."renewals" ADD COLUMN "covers" text;--> statement-breakpoint
ALTER TABLE "estate"."renewals" ADD COLUMN "timeline_id" text;--> statement-breakpoint
ALTER TABLE "estate"."schedules" ADD COLUMN "every_miles" integer;--> statement-breakpoint
ALTER TABLE "estate"."schedules" ADD COLUMN "next_due_miles" integer;--> statement-breakpoint
ALTER TABLE "estate"."renewals" ADD CONSTRAINT "renewals_timeline_id_timeline_id_fk" FOREIGN KEY ("timeline_id") REFERENCES "estate"."timeline"("id") ON DELETE no action ON UPDATE no action;
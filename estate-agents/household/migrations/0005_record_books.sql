ALTER TABLE "estate"."assets" ADD COLUMN "home_plan_id" text;--> statement-breakpoint
ALTER TABLE "estate"."renewals" ADD COLUMN "contact" jsonb;--> statement-breakpoint
ALTER TABLE "estate"."schedules" ADD COLUMN "for_warranty" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "estate"."timeline" ADD COLUMN "pressure_psi" integer;--> statement-breakpoint
ALTER TABLE "estate"."timeline" ADD COLUMN "tds_ppm" integer;--> statement-breakpoint
ALTER TABLE "estate"."assets" ADD CONSTRAINT "assets_home_plan_id_renewals_id_fk" FOREIGN KEY ("home_plan_id") REFERENCES "estate"."renewals"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "estate"."messages" ADD COLUMN "sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "estate"."messages" ADD COLUMN "sent_id" text;--> statement-breakpoint
ALTER TABLE "estate"."messages" ADD COLUMN "problem" text;
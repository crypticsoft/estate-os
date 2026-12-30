ALTER TABLE "estate"."audit_log" ADD COLUMN "turn" text;--> statement-breakpoint
ALTER TABLE "estate"."audit_log" ADD COLUMN "saved" text;--> statement-breakpoint
CREATE INDEX "audit_log_turn" ON "estate"."audit_log" USING btree ("household_id","turn");
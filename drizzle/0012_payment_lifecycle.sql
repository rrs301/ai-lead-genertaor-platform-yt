CREATE TABLE "payment_status_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"user_id" integer,
	"from_state" text,
	"to_state" text NOT NULL,
	"source" text NOT NULL,
	"reason" text,
	"provider_event_id" text,
	"dedupe_key" text NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "payment_status_history_dedupe_key_unique" UNIQUE("dedupe_key")
);
--> statement-breakpoint
ALTER TABLE "checkout_sessions" ADD COLUMN "provider_status" text;--> statement-breakpoint
ALTER TABLE "checkout_sessions" ADD COLUMN "payment_status" text;--> statement-breakpoint
ALTER TABLE "checkout_sessions" ADD COLUMN "last_checked_at" timestamp;--> statement-breakpoint
ALTER TABLE "checkout_sessions" ADD COLUMN "expires_at" timestamp;--> statement-breakpoint
ALTER TABLE "checkout_sessions" ADD COLUMN "failure_code" text;--> statement-breakpoint
ALTER TABLE "checkout_sessions" ADD COLUMN "failure_message" text;--> statement-breakpoint
ALTER TABLE "payment_status_history" ADD CONSTRAINT "payment_status_history_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payment_status_history_entity_idx" ON "payment_status_history" USING btree ("entity_type","entity_id","created_at");--> statement-breakpoint
CREATE INDEX "payment_status_history_user_idx" ON "payment_status_history" USING btree ("user_id","created_at");
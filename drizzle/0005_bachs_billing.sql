CREATE TABLE "bachs_webhook_events" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"event_created_at" timestamp NOT NULL,
	"received_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "bachs_customer_id" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "bachs_subscription_id" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "bachs_product_id" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "bachs_subscription_status" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "bachs_current_period_end" timestamp;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "bachs_cancel_at_period_end" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "bachs_subscription_updated_at" timestamp;--> statement-breakpoint
CREATE UNIQUE INDEX "users_bachs_customer_id_unique" ON "users" USING btree ("bachs_customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_bachs_subscription_id_unique" ON "users" USING btree ("bachs_subscription_id");
CREATE TABLE "lead_integration_syncs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lead_id" uuid NOT NULL,
	"user_id" integer NOT NULL,
	"provider" text NOT NULL,
	"external_id" text,
	"external_url" text,
	"status" text DEFAULT 'synced' NOT NULL,
	"error" text,
	"synced_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_integrations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" integer NOT NULL,
	"provider" text NOT NULL,
	"connected_account_id" text,
	"status" text DEFAULT 'disconnected' NOT NULL,
	"auto_sync" boolean DEFAULT false NOT NULL,
	"min_score" integer DEFAULT 75 NOT NULL,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"last_synced_at" timestamp,
	"last_error" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lead_integration_syncs" ADD CONSTRAINT "lead_integration_syncs_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_integration_syncs" ADD CONSTRAINT "lead_integration_syncs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_integrations" ADD CONSTRAINT "user_integrations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lead_integration_syncs_lead_provider_unique" ON "lead_integration_syncs" USING btree ("lead_id","provider");--> statement-breakpoint
CREATE INDEX "lead_integration_syncs_user_idx" ON "lead_integration_syncs" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_integrations_user_provider_unique" ON "user_integrations" USING btree ("user_id","provider");--> statement-breakpoint
CREATE INDEX "user_integrations_user_idx" ON "user_integrations" USING btree ("user_id");
CREATE TYPE "public"."subscription_state" AS ENUM('free', 'trialing', 'active', 'past_due', 'payment_failed', 'canceling', 'canceled', 'expired', 'suspended');--> statement-breakpoint
ALTER TYPE "public"."user_plan" ADD VALUE 'starter' BEFORE 'pro';--> statement-breakpoint
ALTER TYPE "public"."user_plan" ADD VALUE 'growth' BEFORE 'pro';--> statement-breakpoint
ALTER TYPE "public"."user_plan" ADD VALUE 'agency' BEFORE 'pro';--> statement-breakpoint
CREATE TABLE "admin_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"admin_user_id" integer NOT NULL,
	"target_user_id" integer,
	"action" text NOT NULL,
	"reason" text NOT NULL,
	"before_state" jsonb,
	"after_state" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "api_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" integer NOT NULL,
	"name" text NOT NULL,
	"key_prefix" text NOT NULL,
	"key_hash" text NOT NULL,
	"last_used_at" timestamp,
	"revoked_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "api_keys_key_hash_unique" UNIQUE("key_hash")
);
--> statement-breakpoint
CREATE TABLE "billing_customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" integer NOT NULL,
	"bachs_customer_id" text NOT NULL,
	"email" text NOT NULL,
	"name" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "billing_customers_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "billing_customers_bachs_customer_id_unique" UNIQUE("bachs_customer_id")
);
--> statement-breakpoint
CREATE TABLE "billing_notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" integer NOT NULL,
	"event_type" text NOT NULL,
	"dedupe_key" text NOT NULL,
	"channel" text DEFAULT 'email' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"recipient_email" text NOT NULL,
	"subject" text NOT NULL,
	"error_message" text,
	"sent_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "billing_notifications_dedupe_key_unique" UNIQUE("dedupe_key")
);
--> statement-breakpoint
CREATE TABLE "checkout_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" integer NOT NULL,
	"bachs_checkout_id" text,
	"idempotency_key" text NOT NULL,
	"kind" text NOT NULL,
	"plan_slug" text,
	"billing_interval" text,
	"bachs_product_id" text NOT NULL,
	"amount_cents" integer,
	"currency" text DEFAULT 'USD' NOT NULL,
	"status" text DEFAULT 'created' NOT NULL,
	"replaces_subscription_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"completed_at" timestamp,
	CONSTRAINT "checkout_sessions_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "credit_balances" (
	"user_id" integer PRIMARY KEY NOT NULL,
	"monthly_credits_limit" integer DEFAULT 3 NOT NULL,
	"monthly_credits_remaining" integer DEFAULT 3 NOT NULL,
	"monthly_period_start" timestamp NOT NULL,
	"monthly_period_end" timestamp NOT NULL,
	"trial_credits_remaining" integer DEFAULT 0 NOT NULL,
	"purchased_credits_remaining" integer DEFAULT 0 NOT NULL,
	"reserved_credits" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "credit_ledger_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" integer NOT NULL,
	"bucket" text NOT NULL,
	"entry_type" text NOT NULL,
	"amount" integer NOT NULL,
	"balance_after" integer NOT NULL,
	"run_id" uuid,
	"reservation_id" uuid,
	"topup_id" uuid,
	"payment_transaction_id" uuid,
	"admin_user_id" integer,
	"reason" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "credit_ledger_entries_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "credit_reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" integer NOT NULL,
	"run_id" uuid NOT NULL,
	"search_mode" "lead_run_mode" NOT NULL,
	"credits_reserved" integer NOT NULL,
	"from_monthly" integer DEFAULT 0 NOT NULL,
	"from_trial" integer DEFAULT 0 NOT NULL,
	"from_topup" integer DEFAULT 0 NOT NULL,
	"topup_allocations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"credits_finalized" integer DEFAULT 0 NOT NULL,
	"credits_refunded" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'reserved' NOT NULL,
	"refund_reason" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"finalized_at" timestamp,
	CONSTRAINT "credit_reservations_run_id_unique" UNIQUE("run_id")
);
--> statement-breakpoint
CREATE TABLE "payment_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" integer NOT NULL,
	"subscription_id" uuid,
	"bachs_payment_id" text,
	"bachs_checkout_id" text,
	"bachs_invoice_id" text,
	"kind" text NOT NULL,
	"status" text NOT NULL,
	"amount_cents" integer DEFAULT 0 NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"billing_reason" text,
	"failure_code" text,
	"failure_message" text,
	"attempt_count" integer DEFAULT 1 NOT NULL,
	"next_retry_at" timestamp,
	"paid_at" timestamp,
	"refunded_at" timestamp,
	"disputed_at" timestamp,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "payment_transactions_bachs_payment_id_unique" UNIQUE("bachs_payment_id")
);
--> statement-breakpoint
CREATE TABLE "run_cost_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"user_id" integer,
	"business_id" uuid NOT NULL,
	"search_mode" "lead_run_mode" NOT NULL,
	"plan_slug" text DEFAULT 'free' NOT NULL,
	"credits_reserved" integer DEFAULT 0 NOT NULL,
	"credits_consumed" integer DEFAULT 0 NOT NULL,
	"ai_model_names" text[] DEFAULT '{}'::text[] NOT NULL,
	"ai_calls" integer DEFAULT 0 NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"tavily_credits" integer DEFAULT 0 NOT NULL,
	"hunter_credits" integer DEFAULT 0 NOT NULL,
	"browser_steps" integer DEFAULT 0 NOT NULL,
	"browser_duration_ms" integer DEFAULT 0 NOT NULL,
	"retry_count" integer DEFAULT 0 NOT NULL,
	"execution_duration_ms" integer DEFAULT 0 NOT NULL,
	"estimated_cost_micros" integer DEFAULT 0 NOT NULL,
	"leads_discovered" integer DEFAULT 0 NOT NULL,
	"qualified_leads" integer DEFAULT 0 NOT NULL,
	"run_status" text NOT NULL,
	"failure_reason" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "run_cost_records_run_id_unique" UNIQUE("run_id")
);
--> statement-breakpoint
CREATE TABLE "subscription_entitlement_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" integer NOT NULL,
	"previous_plan" text,
	"new_plan" text NOT NULL,
	"previous_state" text,
	"new_state" text NOT NULL,
	"source" text NOT NULL,
	"reason" text NOT NULL,
	"actor_user_id" integer,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subscription_plans" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"monthly_price_cents" integer NOT NULL,
	"annual_price_cents" integer NOT NULL,
	"monthly_credits" integer NOT NULL,
	"max_leads_per_search" integer NOT NULL,
	"max_businesses" integer NOT NULL,
	"max_seats" integer NOT NULL,
	"max_active_schedules" integer NOT NULL,
	"features" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"bachs_monthly_product_id" text,
	"bachs_yearly_product_id" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" integer NOT NULL,
	"plan_slug" text NOT NULL,
	"billing_interval" text DEFAULT 'monthly' NOT NULL,
	"status" "subscription_state" DEFAULT 'active' NOT NULL,
	"provider_status" text NOT NULL,
	"bachs_subscription_id" text NOT NULL,
	"bachs_customer_id" text NOT NULL,
	"bachs_product_id" text NOT NULL,
	"price_cents" integer,
	"currency" text DEFAULT 'USD' NOT NULL,
	"current_period_start" timestamp,
	"current_period_end" timestamp,
	"cancel_at_period_end" boolean DEFAULT false NOT NULL,
	"canceled_at" timestamp,
	"cancel_reason" text,
	"past_due_since" timestamp,
	"grace_period_ends_at" timestamp,
	"dunning_stage" integer DEFAULT 0 NOT NULL,
	"last_dunning_sent_at" timestamp,
	"last_event_created_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "subscriptions_bachs_subscription_id_unique" UNIQUE("bachs_subscription_id")
);
--> statement-breakpoint
CREATE TABLE "topup_purchases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" integer NOT NULL,
	"payment_transaction_id" uuid,
	"bachs_payment_id" text,
	"bachs_checkout_id" text,
	"credits_granted" integer NOT NULL,
	"credits_remaining" integer NOT NULL,
	"amount_cents" integer NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"purchased_at" timestamp DEFAULT now() NOT NULL,
	"expires_at" timestamp NOT NULL,
	"expired_processed_at" timestamp,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "topup_purchases_bachs_payment_id_unique" UNIQUE("bachs_payment_id")
);
--> statement-breakpoint
CREATE TABLE "trial_claims" (
	"normalized_email_hash" text PRIMARY KEY NOT NULL,
	"first_user_id" integer,
	"claimed_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" integer NOT NULL,
	"normalized_email_hash" text NOT NULL,
	"plan_slug" text DEFAULT 'growth' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"credits_granted" integer DEFAULT 10 NOT NULL,
	"credits_remaining" integer DEFAULT 10 NOT NULL,
	"started_at" timestamp DEFAULT now() NOT NULL,
	"expires_at" timestamp NOT NULL,
	"ended_at" timestamp,
	"converted_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "trials_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
ALTER TABLE "bachs_webhook_events" ADD COLUMN "processing_status" text DEFAULT 'received' NOT NULL;--> statement-breakpoint
ALTER TABLE "bachs_webhook_events" ADD COLUMN "attempts" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "bachs_webhook_events" ADD COLUMN "related_customer_id" text;--> statement-breakpoint
ALTER TABLE "bachs_webhook_events" ADD COLUMN "related_subscription_id" text;--> statement-breakpoint
ALTER TABLE "bachs_webhook_events" ADD COLUMN "related_user_id" integer;--> statement-breakpoint
ALTER TABLE "bachs_webhook_events" ADD COLUMN "payload" jsonb;--> statement-breakpoint
ALTER TABLE "bachs_webhook_events" ADD COLUMN "error_message" text;--> statement-breakpoint
ALTER TABLE "bachs_webhook_events" ADD COLUMN "completed_at" timestamp;--> statement-breakpoint
ALTER TABLE "lead_runs" ADD COLUMN "credits_reserved" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "lead_runs" ADD COLUMN "credits_consumed" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "lead_runs" ADD COLUMN "priority" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "lead_runs" ADD COLUMN "plan_at_run" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "role" text DEFAULT 'user' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "subscription_state" "subscription_state" DEFAULT 'free' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "billing_interval" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "bachs_current_period_start" timestamp;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "past_due_since" timestamp;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "grace_period_ends_at" timestamp;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "suspended_at" timestamp;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "suspended_reason" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "legacy_pro_migrated_at" timestamp;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "legacy_pro_entitlement" jsonb;--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_admin_user_id_users_id_fk" FOREIGN KEY ("admin_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_target_user_id_users_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_customers" ADD CONSTRAINT "billing_customers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_notifications" ADD CONSTRAINT "billing_notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkout_sessions" ADD CONSTRAINT "checkout_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_balances" ADD CONSTRAINT "credit_balances_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_ledger_entries" ADD CONSTRAINT "credit_ledger_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_ledger_entries" ADD CONSTRAINT "credit_ledger_entries_run_id_lead_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."lead_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_ledger_entries" ADD CONSTRAINT "credit_ledger_entries_reservation_id_credit_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."credit_reservations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_ledger_entries" ADD CONSTRAINT "credit_ledger_entries_topup_id_topup_purchases_id_fk" FOREIGN KEY ("topup_id") REFERENCES "public"."topup_purchases"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_ledger_entries" ADD CONSTRAINT "credit_ledger_entries_payment_transaction_id_payment_transactions_id_fk" FOREIGN KEY ("payment_transaction_id") REFERENCES "public"."payment_transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_ledger_entries" ADD CONSTRAINT "credit_ledger_entries_admin_user_id_users_id_fk" FOREIGN KEY ("admin_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_reservations" ADD CONSTRAINT "credit_reservations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_reservations" ADD CONSTRAINT "credit_reservations_run_id_lead_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."lead_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_subscription_id_subscriptions_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."subscriptions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_cost_records" ADD CONSTRAINT "run_cost_records_run_id_lead_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."lead_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_cost_records" ADD CONSTRAINT "run_cost_records_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_cost_records" ADD CONSTRAINT "run_cost_records_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_entitlement_history" ADD CONSTRAINT "subscription_entitlement_history_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_entitlement_history" ADD CONSTRAINT "subscription_entitlement_history_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topup_purchases" ADD CONSTRAINT "topup_purchases_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topup_purchases" ADD CONSTRAINT "topup_purchases_payment_transaction_id_payment_transactions_id_fk" FOREIGN KEY ("payment_transaction_id") REFERENCES "public"."payment_transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trials" ADD CONSTRAINT "trials_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_audit_logs_target_created_idx" ON "admin_audit_logs" USING btree ("target_user_id","created_at");--> statement-breakpoint
CREATE INDEX "api_keys_user_idx" ON "api_keys" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "billing_notifications_user_idx" ON "billing_notifications" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "checkout_sessions_user_idx" ON "checkout_sessions" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "checkout_sessions_bachs_id_unique" ON "checkout_sessions" USING btree ("bachs_checkout_id");--> statement-breakpoint
CREATE INDEX "credit_ledger_user_created_idx" ON "credit_ledger_entries" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "credit_reservations_user_idx" ON "credit_reservations" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "payment_transactions_user_created_idx" ON "payment_transactions" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "payment_transactions_invoice_idx" ON "payment_transactions" USING btree ("bachs_invoice_id");--> statement-breakpoint
CREATE INDEX "payment_transactions_status_idx" ON "payment_transactions" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "run_cost_records_user_created_idx" ON "run_cost_records" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "run_cost_records_mode_created_idx" ON "run_cost_records" USING btree ("search_mode","created_at");--> statement-breakpoint
CREATE INDEX "entitlement_history_user_created_idx" ON "subscription_entitlement_history" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "subscriptions_user_status_idx" ON "subscriptions" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "subscriptions_customer_idx" ON "subscriptions" USING btree ("bachs_customer_id");--> statement-breakpoint
CREATE INDEX "topup_purchases_user_expiry_idx" ON "topup_purchases" USING btree ("user_id","status","expires_at");--> statement-breakpoint
CREATE INDEX "trials_status_expires_idx" ON "trials" USING btree ("status","expires_at");--> statement-breakpoint
CREATE INDEX "trials_email_hash_idx" ON "trials" USING btree ("normalized_email_hash");--> statement-breakpoint
ALTER TABLE "bachs_webhook_events" ADD CONSTRAINT "bachs_webhook_events_related_user_id_users_id_fk" FOREIGN KEY ("related_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bachs_webhook_events_status_idx" ON "bachs_webhook_events" USING btree ("processing_status","received_at");--> statement-breakpoint
CREATE INDEX "bachs_webhook_events_user_idx" ON "bachs_webhook_events" USING btree ("related_user_id");
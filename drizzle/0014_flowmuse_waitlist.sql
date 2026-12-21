CREATE TABLE IF NOT EXISTS "waitlist_subscribers" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "email" text NOT NULL,
  "status" text NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending', 'confirmed', 'unsubscribed')),
  "consent_at" timestamp NOT NULL,
  "confirmed_at" timestamp,
  "source" text NOT NULL DEFAULT 'landing_page',
  "confirmation_token_hash" text,
  "confirmation_expires_at" timestamp,
  "unsubscribe_token_hash" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "waitlist_subscribers_normalized_email_check" CHECK ("email" = lower("email")),
  CONSTRAINT "waitlist_subscribers_confirmation_token_hash_unique" UNIQUE ("confirmation_token_hash"),
  CONSTRAINT "waitlist_subscribers_unsubscribe_token_hash_unique" UNIQUE ("unsubscribe_token_hash")
);
CREATE UNIQUE INDEX IF NOT EXISTS "waitlist_subscribers_email_unique" ON "waitlist_subscribers" (lower("email"));
CREATE INDEX IF NOT EXISTS "waitlist_subscribers_status_created_idx" ON "waitlist_subscribers" ("status", "created_at");

CREATE TABLE IF NOT EXISTS "waitlist_email_deliveries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "subscriber_id" uuid NOT NULL REFERENCES "waitlist_subscribers"("id") ON DELETE CASCADE,
  "kind" text NOT NULL CHECK ("kind" IN ('confirmation', 'welcome', 'launch')),
  "status" text NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending', 'sent', 'failed')),
  "attempts" integer NOT NULL DEFAULT 0,
  "next_attempt_at" timestamp NOT NULL DEFAULT now(),
  "sent_at" timestamp,
  "last_error" text,
  "created_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "waitlist_email_deliveries_subscriber_kind_unique" UNIQUE ("subscriber_id", "kind")
);
CREATE INDEX IF NOT EXISTS "waitlist_email_deliveries_retry_idx" ON "waitlist_email_deliveries" ("status", "next_attempt_at");

CREATE TABLE IF NOT EXISTS "waitlist_campaigns" (
  "id" text PRIMARY KEY,
  "status" text NOT NULL DEFAULT 'queued' CHECK ("status" IN ('queued', 'sending', 'sent')),
  "started_by_user_id" integer NOT NULL REFERENCES "users"("id"),
  "started_at" timestamp NOT NULL DEFAULT now(),
  "completed_at" timestamp
);

CREATE TABLE IF NOT EXISTS "waitlist_rate_limits" (
  "key" text PRIMARY KEY,
  "window_started_at" timestamp NOT NULL,
  "attempts" integer NOT NULL DEFAULT 1
);

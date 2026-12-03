ALTER TABLE "lead_runs"
ADD COLUMN IF NOT EXISTS "evergreen" boolean DEFAULT false NOT NULL;

ALTER TABLE "leads"
ADD COLUMN IF NOT EXISTS "is_evergreen" boolean DEFAULT false NOT NULL;

ALTER TABLE "notification_preferences"
ADD COLUMN IF NOT EXISTS "webhook_enabled" boolean DEFAULT false NOT NULL;

ALTER TABLE "notification_preferences"
ADD COLUMN IF NOT EXISTS "webhook_url" text;

ALTER TABLE "notification_preferences"
ADD COLUMN IF NOT EXISTS "webhook_format" text DEFAULT 'json' NOT NULL;

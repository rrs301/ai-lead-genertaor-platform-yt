ALTER TABLE "businesses"
ADD COLUMN IF NOT EXISTS "targeting_preferences" jsonb
DEFAULT '{"customerType":"both","buyerRoles":[],"companySizes":[],"industries":[],"locations":[],"signals":["recommendation","pain_point","alternative","switching"],"sources":["reddit","hackernews","bluesky","github","web","x","linkedin","instagram","facebook"],"excludeTerms":[]}'::jsonb
NOT NULL;

ALTER TABLE "businesses"
ALTER COLUMN "targeting_preferences"
SET DEFAULT '{"customerType":"B2B","buyerRoles":[],"companySizes":[],"industries":[],"locations":[],"signals":["recommendation","pain_point","alternative","switching"],"sources":["reddit","hackernews","bluesky","github","web","x","linkedin","instagram","facebook"],"excludeTerms":[]}'::jsonb;

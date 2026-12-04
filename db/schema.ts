import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import type { TargetingPreferences } from "@/lib/targeting";

export const userPlan = pgEnum("user_plan", ["free", "pro"]);

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  // Id of the user in Neon Auth — links our row to the auth account.
  authId: text("auth_id").notNull().unique(),
  name: text("name"),
  email: text("email").notNull().unique(),
  image: text("image"),
  // "email" for email/password sign-up, "google" for Google sign-in.
  provider: text("provider").notNull().default("email"),
  plan: userPlan("plan").notNull().default("free"),
  planUpdatedAt: timestamp("plan_updated_at").defaultNow().notNull(),
  bachsCustomerId: text("bachs_customer_id"),
  bachsSubscriptionId: text("bachs_subscription_id"),
  bachsProductId: text("bachs_product_id"),
  bachsSubscriptionStatus: text("bachs_subscription_status"),
  bachsCurrentPeriodEnd: timestamp("bachs_current_period_end"),
  bachsCancelAtPeriodEnd: boolean("bachs_cancel_at_period_end").notNull().default(false),
  bachsSubscriptionUpdatedAt: timestamp("bachs_subscription_updated_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  lastSignInAt: timestamp("last_sign_in_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("users_bachs_customer_id_unique").on(t.bachsCustomerId),
  uniqueIndex("users_bachs_subscription_id_unique").on(t.bachsSubscriptionId),
]);

export const bachsWebhookEvents = pgTable("bachs_webhook_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  eventCreatedAt: timestamp("event_created_at").notNull(),
  receivedAt: timestamp("received_at").defaultNow().notNull(),
});

export const posts = pgTable("posts", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  content: text("content"),
  authorId: integer("author_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const businessStatus = pgEnum("business_status", ["pending", "scanning", "ready", "failed"]);
export const productType = pgEnum("product_type", ["SaaS", "ecommerce", "agency", "app", "other"]);

export type PricingInfo = { model: string; plans: { name: string; price: string }[] };
export type IdealCustomerProfile = {
  roles: string[];
  companySize: string;
  industries: string[];
  painPoints: string[];
};
export type SocialLinks = { x: string | null; linkedin: string | null; instagram: string | null };
export type CrawledPage = { url: string; title: string; text: string };

export const businesses = pgTable(
  "businesses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Nullable for now — will become required once every business is tied to an account.
    userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
    status: businessStatus("status").notNull().default("pending"),

    // What the user typed
    name: text("name").notNull(),
    website: text("website").notNull(),
    description: text("description"),
    targetingPreferences: jsonb("targeting_preferences")
      .$type<TargetingPreferences>()
      .notNull()
      .default(sql`'{"customerType":"B2B","buyerRoles":[],"companySizes":[],"industries":[],"locations":[],"signals":["recommendation","pain_point","alternative","switching"],"sources":["reddit","hackernews","bluesky","github","web","x","linkedin","instagram","facebook"],"excludeTerms":[]}'::jsonb`),

    // What the agent extracted
    tagline: text("tagline"),
    summary: text("summary"),
    industry: text("industry"),
    productType: productType("product_type"),
    features: text("features").array().notNull().default(sql`'{}'::text[]`),
    pricing: jsonb("pricing").$type<PricingInfo>(),
    targetAudience: text("target_audience").array().notNull().default(sql`'{}'::text[]`),
    idealCustomerProfile: jsonb("ideal_customer_profile").$type<IdealCustomerProfile>(),
    keywords: text("keywords").array().notNull().default(sql`'{}'::text[]`),
    competitors: text("competitors").array().notNull().default(sql`'{}'::text[]`),
    socialLinks: jsonb("social_links").$type<SocialLinks>(),
    logoUrl: text("logo_url"),

    rawPages: jsonb("raw_pages").$type<CrawledPage[]>().notNull().default([]),
    error: text("error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex("businesses_user_website_unique").on(t.userId, t.website)]
);

/* ---------- Lead generation ---------- */

export const leadRunner = pgEnum("lead_runner", ["local", "cloudhike"]);
export const leadRunStatus = pgEnum("lead_run_status", ["queued", "running", "succeeded", "failed"]);
export const leadPlatform = pgEnum("lead_platform", [
  "reddit",
  "hackernews",
  "bluesky",
  "github",
  "x",
  "linkedin",
  "web",
  "instagram",
  "facebook",
]);
// "quick" = free public-web agent only; "deep" = web phase + cloud computer phase in one run.
export const leadRunMode = pgEnum("lead_run_mode", ["quick", "deep"]);
export const humanAction = pgEnum("human_action", ["login", "captcha", "verification", "other"]);
// Which agent found the lead: the public-web agent or the cloud-computer agent.
export const leadSource = pgEnum("lead_source", ["web", "computer"]);
export const leadStatus = pgEnum("lead_status", ["new", "contacted", "replied", "ignored"]);
export const emailSource = pgEnum("email_source", ["post", "website", "hunter"]);

export type LeadQuery = {
  query: string;
  platform: "reddit" | "hackernews" | "bluesky" | "github" | "web" | "x" | "linkedin" | "instagram" | "facebook";
  site?: string | null;
};
export type LeadDrafts = {
  replyComment: string;
  directMessage: string;
  coldEmail: { subject: string; body: string } | null;
};

export const leadRunTrigger = pgEnum("lead_run_trigger", ["manual", "schedule"]);
export const leadScheduleFrequency = pgEnum("lead_schedule_frequency", ["daily", "weekdays", "weekly"]);
export const leadScheduleStatus = pgEnum("lead_schedule_status", ["started", "skipped_quota", "skipped_active", "failed"]);

export const leadSchedules = pgTable(
  "lead_schedules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    mode: leadRunMode("mode").notNull(),
    frequency: leadScheduleFrequency("frequency").notNull(),
    timeOfDay: text("time_of_day").notNull(),
    dayOfWeek: integer("day_of_week"),
    timezone: text("timezone").notNull(),
    cron: text("cron").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    cloudhikeScheduleId: text("cloudhike_schedule_id"),
    lastRunAt: timestamp("last_run_at"),
    lastRunId: uuid("last_run_id").references((): AnyPgColumn => leadRuns.id, { onDelete: "set null" }),
    lastStatus: leadScheduleStatus("last_status"),
    lastMessage: text("last_message"),
    nextRunAt: timestamp("next_run_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull().$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("lead_schedules_business_cron_unique").on(t.businessId, t.cron),
    index("lead_schedules_user_idx").on(t.userId),
  ]
);

// Keep provider delivery IDs even after the corresponding lead run finishes or fails.
export const leadScheduleDeliveries = pgTable(
  "lead_schedule_deliveries",
  {
    id: text("id").primaryKey(),
    scheduleId: uuid("schedule_id").notNull().references(() => leadSchedules.id, { onDelete: "cascade" }),
    receivedAt: timestamp("received_at").defaultNow().notNull(),
  },
  (t) => [index("lead_schedule_deliveries_schedule_time_idx").on(t.scheduleId, t.receivedAt)]
);

export const leadRuns = pgTable(
  "lead_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    // Historic runs for ownerless businesses have no user to backfill.
    userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
    trigger: leadRunTrigger("trigger").notNull().default("manual"),
    scheduleId: uuid("schedule_id").references(() => leadSchedules.id, { onDelete: "set null" }),
    leadCap: integer("lead_cap"),
    runner: leadRunner("runner").notNull().default("local"),
    jobRunId: text("job_run_id"),
    status: leadRunStatus("status").notNull().default("queued"),
    currentStep: text("current_step"),
    // Latest short agent thought shown in the UI (max 120 chars).
    thinking: text("thinking"),
    progress: integer("progress").notNull().default(0),
    sources: text("sources").array().notNull().default(sql`'{}'::text[]`),
    queries: jsonb("queries").$type<LeadQuery[]>().notNull().default([]),
    leadsFound: integer("leads_found").notNull().default(0),
    hotLeads: integer("hot_leads").notNull().default(0),
    emailsFound: integer("emails_found").notNull().default(0),
    mode: leadRunMode("mode").notNull().default("quick"),
    evergreen: boolean("evergreen").notNull().default(false),
    // Human-in-the-loop: the computer agent hit a login wall / CAPTCHA / 2FA and is waiting.
    needsHuman: boolean("needs_human").notNull().default(false),
    humanReason: text("human_reason"),
    humanAction: humanAction("human_action"),
    // CloudHike computer id used by the deep phase (set when phase 2 starts). Never sent to the browser.
    computerId: text("computer_id"),
    turns: integer("turns").notNull().default(0),
    // Set by "Stop agent"; the computer agent finishes cleanly on its next turn.
    stopRequested: boolean("stop_requested").notNull().default(false),
    // Non-error hint shown when the run ends, e.g. "Connect a social account for deeper results".
    notice: text("notice"),
    error: text("error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    startedAt: timestamp("started_at"),
    finishedAt: timestamp("finished_at"),
  },
  (t) => [
    index("lead_runs_business_created_idx").on(t.businessId, t.createdAt),
    index("lead_runs_user_created_idx").on(t.userId, t.createdAt),
  ]
);

export const leads = pgTable(
  "leads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    runId: uuid("run_id").references(() => leadRuns.id, { onDelete: "set null" }),
    platform: leadPlatform("platform").notNull(),
    personName: text("person_name"),
    username: text("username"),
    profileUrl: text("profile_url"),
    role: text("role"),
    company: text("company"),
    companyDomain: text("company_domain"),
    location: text("location"),
    email: text("email"),
    emailSource: emailSource("email_source"),
    // 0-100
    emailConfidence: integer("email_confidence"),
    postUrl: text("post_url").notNull(),
    postExcerpt: text("post_excerpt"),
    postedAt: timestamp("posted_at"),
    intentScore: integer("intent_score").notNull().default(0),
    fitScore: integer("fit_score").notNull().default(0),
    score: integer("score").notNull().default(0),
    reason: text("reason"),
    status: leadStatus("status").notNull().default("new"),
    // The sales workflow is deliberately separate from the legacy lead status so it can evolve
    // without rewriting historic status values.
    outreachStatus: text("outreach_status").notNull().default("new"),
    outreachNotes: text("outreach_notes").notNull().default(""),
    followUpAt: timestamp("follow_up_at"),
    followUpNotifiedAt: timestamp("follow_up_notified_at"),
    lastOutreachAt: timestamp("last_outreach_at"),
    drafts: jsonb("drafts").$type<LeadDrafts>(),
    source: leadSource("source").notNull().default("web"),
    isEvergreen: boolean("is_evergreen").notNull().default(false),
    // Short note on what the computer agent saw on screen (no images are stored).
    screenshotNote: text("screenshot_note"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("leads_business_post_url_unique").on(t.businessId, t.postUrl),
    index("leads_business_created_idx").on(t.businessId, t.createdAt),
    index("leads_follow_up_idx").on(t.followUpAt),
  ]
);

export const outreachActivities = pgTable(
  "outreach_activities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    detail: text("detail").notNull().default(""),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("outreach_activities_lead_created_idx").on(t.leadId, t.createdAt)]
);

export const notificationPreferences = pgTable("notification_preferences", {
  userId: integer("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  inAppEnabled: boolean("in_app_enabled").notNull().default(true),
  emailEnabled: boolean("email_enabled").notNull().default(false),
  emailFrequency: text("email_frequency").notNull().default("immediate"),
  leadAlertsEnabled: boolean("lead_alerts_enabled").notNull().default(true),
  leadScoreThreshold: integer("lead_score_threshold").notNull().default(75),
  runAlertsEnabled: boolean("run_alerts_enabled").notNull().default(true),
  scheduleAlertsEnabled: boolean("schedule_alerts_enabled").notNull().default(true),
  digestTime: text("digest_time").notNull().default("09:00"),
  timezone: text("timezone").notNull().default("UTC"),
  digestScheduleId: text("digest_schedule_id"),
  webhookEnabled: boolean("webhook_enabled").notNull().default(false),
  webhookUrl: text("webhook_url"),
  webhookFormat: text("webhook_format").notNull().default("json"),
  updatedAt: timestamp("updated_at").defaultNow().notNull().$onUpdate(() => new Date()),
});

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    businessId: uuid("business_id").references(() => businesses.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "cascade" }),
    runId: uuid("run_id").references(() => leadRuns.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    href: text("href").notNull().default("/notifications"),
    readAt: timestamp("read_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("notifications_user_dedupe_unique").on(t.userId, t.dedupeKey),
    index("notifications_user_created_idx").on(t.userId, t.createdAt),
  ]
);

export const notificationDeliveries = pgTable(
  "notification_deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    notificationId: uuid("notification_id").notNull().references(() => notifications.id, { onDelete: "cascade" }),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    scheduledFor: timestamp("scheduled_for").defaultNow().notNull(),
    lockedAt: timestamp("locked_at"),
    sentAt: timestamp("sent_at"),
    lastError: text("last_error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("notification_deliveries_notification_unique").on(t.notificationId),
    index("notification_deliveries_pending_idx").on(t.status, t.scheduledFor),
  ]
);

/* ---------- Cloud computer + social connections ---------- */

export const computers = pgTable("computers", {
  id: serial("id").primaryKey(),
  // One computer per user — never shared (it holds that user's browser sign-ins).
  userId: integer("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  computerId: text("computer_id").notNull(),
  // creating | running | stopping | stopped | archived | error (last seen)
  state: text("state").notNull().default("creating"),
  lastUsedAt: timestamp("last_used_at").defaultNow().notNull(),
  // Heartbeat from the Connect page; a finished deep run won't stop the computer while it's being viewed.
  lastViewedAt: timestamp("last_viewed_at"),
});

export const socialPlatform = pgEnum("social_platform", ["x", "linkedin", "instagram", "reddit", "facebook"]);
export const socialStatus = pgEnum("social_status", ["not_connected", "connecting", "connected", "expired"]);

// Only records the status — the session itself lives in the computer's Chrome profile.
export const socialConnections = pgTable(
  "social_connections",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    platform: socialPlatform("platform").notNull(),
    status: socialStatus("status").notNull().default("not_connected"),
    accountHandle: text("account_handle"),
    lastVerifiedAt: timestamp("last_verified_at"),
  },
  (t) => [uniqueIndex("social_connections_user_platform_unique").on(t.userId, t.platform)]
);

/* ---------- Composio third-party integrations ---------- */

export type IntegrationProvider = "hubspot" | "googlesheets" | "notion" | "slack" | "gmail";
export type IntegrationConnectionStatus = "disconnected" | "pending" | "connected" | "expired" | "error";

export type IntegrationTargetConfig = {
  channelId?: string | null;
  channelName?: string | null;
  spreadsheetId?: string | null;
  spreadsheetName?: string | null;
  sheetName?: string | null;
  databaseId?: string | null;
  databaseTitle?: string | null;
};

export const userIntegrations = pgTable(
  "user_integrations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").$type<IntegrationProvider>().notNull(),
    connectedAccountId: text("connected_account_id"),
    status: text("status").$type<IntegrationConnectionStatus>().notNull().default("disconnected"),
    autoSync: boolean("auto_sync").notNull().default(false),
    minScore: integer("min_score").notNull().default(75),
    config: jsonb("config").$type<IntegrationTargetConfig>().notNull().default({}),
    lastSyncedAt: timestamp("last_synced_at"),
    lastError: text("last_error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("user_integrations_user_provider_unique").on(t.userId, t.provider),
    index("user_integrations_user_idx").on(t.userId),
  ]
);

export const leadIntegrationSyncs = pgTable(
  "lead_integration_syncs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").$type<IntegrationProvider>().notNull(),
    externalId: text("external_id"),
    externalUrl: text("external_url"),
    status: text("status").$type<"synced" | "failed">().notNull().default("synced"),
    error: text("error"),
    syncedAt: timestamp("synced_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("lead_integration_syncs_lead_provider_unique").on(t.leadId, t.provider),
    index("lead_integration_syncs_user_idx").on(t.userId),
  ]
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Post = typeof posts.$inferSelect;
export type NewPost = typeof posts.$inferInsert;
export type Business = typeof businesses.$inferSelect;
export type NewBusiness = typeof businesses.$inferInsert;
export type BusinessStatus = (typeof businessStatus.enumValues)[number];
export type ProductType = (typeof productType.enumValues)[number];
export type LeadRun = typeof leadRuns.$inferSelect;
export type NewLeadRun = typeof leadRuns.$inferInsert;
export type LeadRunStatus = (typeof leadRunStatus.enumValues)[number];
export type Lead = typeof leads.$inferSelect;
export type NewLead = typeof leads.$inferInsert;
export type LeadPlatform = (typeof leadPlatform.enumValues)[number];
export type EmailSource = (typeof emailSource.enumValues)[number];
export type LeadRunMode = (typeof leadRunMode.enumValues)[number];
export type HumanAction = (typeof humanAction.enumValues)[number];
export type LeadSource = (typeof leadSource.enumValues)[number];
export type Computer = typeof computers.$inferSelect;
export type SocialPlatform = (typeof socialPlatform.enumValues)[number];
export type SocialStatus = (typeof socialStatus.enumValues)[number];
export type SocialConnection = typeof socialConnections.$inferSelect;
export type UserIntegration = typeof userIntegrations.$inferSelect;
export type LeadIntegrationSync = typeof leadIntegrationSyncs.$inferSelect;

export type LeadSchedule = typeof leadSchedules.$inferSelect;

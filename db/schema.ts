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

export const userPlan = pgEnum("user_plan", ["free", "starter", "growth", "agency", "pro"]);

export const subscriptionStateEnum = pgEnum("subscription_state", [
  "free",
  "trialing",
  "active",
  "past_due",
  "payment_failed",
  "canceling",
  "canceled",
  "expired",
  "suspended",
]);

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  // Id of the user in Neon Auth — links our row to the auth account.
  authId: text("auth_id").notNull().unique(),
  name: text("name"),
  email: text("email").notNull().unique(),
  image: text("image"),
  // "email" for email/password sign-up, "google" for Google sign-in.
  provider: text("provider").notNull().default("email"),
  role: text("role").notNull().default("user"),
  plan: userPlan("plan").notNull().default("free"),
  subscriptionState: subscriptionStateEnum("subscription_state").notNull().default("free"),
  billingInterval: text("billing_interval"),
  planUpdatedAt: timestamp("plan_updated_at").defaultNow().notNull(),
  bachsCustomerId: text("bachs_customer_id"),
  bachsSubscriptionId: text("bachs_subscription_id"),
  bachsProductId: text("bachs_product_id"),
  bachsSubscriptionStatus: text("bachs_subscription_status"),
  bachsCurrentPeriodStart: timestamp("bachs_current_period_start"),
  bachsCurrentPeriodEnd: timestamp("bachs_current_period_end"),
  bachsCancelAtPeriodEnd: boolean("bachs_cancel_at_period_end").notNull().default(false),
  bachsSubscriptionUpdatedAt: timestamp("bachs_subscription_updated_at"),
  pastDueSince: timestamp("past_due_since"),
  gracePeriodEndsAt: timestamp("grace_period_ends_at"),
  suspendedAt: timestamp("suspended_at"),
  suspendedReason: text("suspended_reason"),
  legacyProMigratedAt: timestamp("legacy_pro_migrated_at"),
  legacyProEntitlement: jsonb("legacy_pro_entitlement").$type<{
    originalPlan: "pro";
    mappedTo: "starter" | "growth" | "agency" | "pro";
    cadence: "monthly" | "yearly" | null;
    monthlyCreditsOverride: number;
    maxLeadsOverride: number | null;
    notes: string;
  } | null>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  lastSignInAt: timestamp("last_sign_in_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("users_bachs_customer_id_unique").on(t.bachsCustomerId),
  uniqueIndex("users_bachs_subscription_id_unique").on(t.bachsSubscriptionId),
]);

export const bachsWebhookEvents = pgTable(
  "bachs_webhook_events",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    eventCreatedAt: timestamp("event_created_at").notNull(),
    receivedAt: timestamp("received_at").defaultNow().notNull(),
    processingStatus: text("processing_status").notNull().default("received"),
    attempts: integer("attempts").notNull().default(1),
    relatedCustomerId: text("related_customer_id"),
    relatedSubscriptionId: text("related_subscription_id"),
    relatedUserId: integer("related_user_id").references(() => users.id, { onDelete: "set null" }),
    payload: jsonb("payload").$type<Record<string, unknown>>(),
    errorMessage: text("error_message"),
    completedAt: timestamp("completed_at"),
  },
  (t) => [
    index("bachs_webhook_events_status_idx").on(t.processingStatus, t.receivedAt),
    index("bachs_webhook_events_user_idx").on(t.relatedUserId),
  ]
);

export const posts = pgTable("posts", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  content: text("content"),
  authorId: integer("author_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const workspaces = pgTable("workspaces", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerUserId: integer("owner_user_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const workspaceMembers = pgTable("workspace_members", {
  id: serial("id").primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text("role").notNull().default("owner"),
  joinedAt: timestamp("joined_at").defaultNow().notNull(),
  invitedByUserId: integer("invited_by_user_id").references(() => users.id, { onDelete: "set null" }),
}, (t) => [uniqueIndex("workspace_members_workspace_user_unique").on(t.workspaceId, t.userId), index("workspace_members_user_idx").on(t.userId), index("workspace_members_workspace_idx").on(t.workspaceId)]);

export const workspaceInvitations = pgTable("workspace_invitations", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  role: text("role").notNull().default("member"),
  tokenHash: text("token_hash").notNull().unique(),
  invitedByUserId: integer("invited_by_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("pending"),
  expiresAt: timestamp("expires_at").notNull(),
  acceptedAt: timestamp("accepted_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [index("workspace_invitations_workspace_status_idx").on(t.workspaceId, t.status), index("workspace_invitations_email_idx").on(t.email)]);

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
    creditsReserved: integer("credits_reserved").notNull().default(0),
    creditsConsumed: integer("credits_consumed").notNull().default(0),
    priority: boolean("priority").notNull().default(false),
    planAtRun: text("plan_at_run"),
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

/* ---------- Billing, Subscriptions, Credits & Cost Ledger ---------- */

export const subscriptionPlans = pgTable("subscription_plans", {
  slug: text("slug").primaryKey(),
  name: text("name").notNull(),
  monthlyPriceCents: integer("monthly_price_cents").notNull(),
  annualPriceCents: integer("annual_price_cents").notNull(),
  monthlyCredits: integer("monthly_credits").notNull(),
  maxLeadsPerSearch: integer("max_leads_per_search").notNull(),
  maxBusinesses: integer("max_businesses").notNull(),
  maxSeats: integer("max_seats").notNull(),
  maxActiveSchedules: integer("max_active_schedules").notNull(),
  features: jsonb("features").$type<Record<string, boolean | number | string>>().notNull().default({}),
  bachsMonthlyProductId: text("bachs_monthly_product_id"),
  bachsYearlyProductId: text("bachs_yearly_product_id"),
  isActive: boolean("is_active").notNull().default(true),
  updatedAt: timestamp("updated_at").defaultNow().notNull().$onUpdate(() => new Date()),
});

export const billingCustomers = pgTable(
  "billing_customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: integer("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    bachsCustomerId: text("bachs_customer_id").notNull().unique(),
    email: text("email").notNull(),
    name: text("name"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull().$onUpdate(() => new Date()),
  }
);

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    planSlug: text("plan_slug").notNull(),
    billingInterval: text("billing_interval").notNull().default("monthly"),
    status: subscriptionStateEnum("status").notNull().default("active"),
    providerStatus: text("provider_status").notNull(),
    bachsSubscriptionId: text("bachs_subscription_id").notNull().unique(),
    bachsCustomerId: text("bachs_customer_id").notNull(),
    bachsProductId: text("bachs_product_id").notNull(),
    priceCents: integer("price_cents"),
    currency: text("currency").notNull().default("USD"),
    currentPeriodStart: timestamp("current_period_start"),
    currentPeriodEnd: timestamp("current_period_end"),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    canceledAt: timestamp("canceled_at"),
    cancelReason: text("cancel_reason"),
    pastDueSince: timestamp("past_due_since"),
    gracePeriodEndsAt: timestamp("grace_period_ends_at"),
    dunningStage: integer("dunning_stage").notNull().default(0),
    lastDunningSentAt: timestamp("last_dunning_sent_at"),
    lastEventCreatedAt: timestamp("last_event_created_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull().$onUpdate(() => new Date()),
  },
  (t) => [
    index("subscriptions_user_status_idx").on(t.userId, t.status),
    index("subscriptions_customer_idx").on(t.bachsCustomerId),
  ]
);

export const checkoutSessions = pgTable(
  "checkout_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    bachsCheckoutId: text("bachs_checkout_id"),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    kind: text("kind").notNull(), // "subscription" | "topup"
    planSlug: text("plan_slug"),
    billingInterval: text("billing_interval"),
    bachsProductId: text("bachs_product_id").notNull(),
    amountCents: integer("amount_cents"),
    currency: text("currency").notNull().default("USD"),
    status: text("status").notNull().default("created"), // lifecycle state, see lib/billing/payment-state.ts
    /** Provider checkout status: open | completed | expired | cancelled. */
    providerStatus: text("provider_status"),
    /** Provider payment_status: paid | no_payment_required | failed | pending. */
    paymentStatus: text("payment_status"),
    /** Last time the server asked the provider for the real status. */
    lastCheckedAt: timestamp("last_checked_at"),
    /** Provider checkout expiry, when it reports one. */
    expiresAt: timestamp("expires_at"),
    failureCode: text("failure_code"),
    failureMessage: text("failure_message"),
    replacesSubscriptionId: text("replaces_subscription_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    completedAt: timestamp("completed_at"),
  },
  (t) => [
    index("checkout_sessions_user_idx").on(t.userId, t.createdAt),
    uniqueIndex("checkout_sessions_bachs_id_unique").on(t.bachsCheckoutId),
  ]
);

/**
 * Append-only audit trail of every payment/checkout state move. A unique
 * dedupe key makes webhook retries safe: the same event cannot write twice.
 */
export const paymentStatusHistory = pgTable(
  "payment_status_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entityType: text("entity_type").notNull(), // "checkout" | "payment"
    entityId: text("entity_id").notNull(),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    fromState: text("from_state"),
    toState: text("to_state").notNull(),
    source: text("source").notNull(), // "webhook" | "verification" | "checkout" | "reconcile" | "admin"
    reason: text("reason"),
    providerEventId: text("provider_event_id"),
    dedupeKey: text("dedupe_key").notNull().unique(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("payment_status_history_entity_idx").on(t.entityType, t.entityId, t.createdAt),
    index("payment_status_history_user_idx").on(t.userId, t.createdAt),
  ]
);

export const paymentTransactions = pgTable(
  "payment_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    subscriptionId: uuid("subscription_id").references(() => subscriptions.id, { onDelete: "set null" }),
    bachsPaymentId: text("bachs_payment_id").unique(),
    bachsCheckoutId: text("bachs_checkout_id"),
    bachsInvoiceId: text("bachs_invoice_id"),
    kind: text("kind").notNull(), // "subscription" | "renewal" | "topup" | "refund" | "chargeback"
    status: text("status").notNull(), // "pending" | "succeeded" | "failed" | "refunded" | "partially_refunded" | "disputed" | "canceled"
    amountCents: integer("amount_cents").notNull().default(0),
    currency: text("currency").notNull().default("USD"),
    billingReason: text("billing_reason"),
    failureCode: text("failure_code"),
    failureMessage: text("failure_message"),
    attemptCount: integer("attempt_count").notNull().default(1),
    nextRetryAt: timestamp("next_retry_at"),
    paidAt: timestamp("paid_at"),
    refundedAt: timestamp("refunded_at"),
    disputedAt: timestamp("disputed_at"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull().$onUpdate(() => new Date()),
  },
  (t) => [
    index("payment_transactions_user_created_idx").on(t.userId, t.createdAt),
    index("payment_transactions_invoice_idx").on(t.bachsInvoiceId),
    index("payment_transactions_status_idx").on(t.status, t.createdAt),
  ]
);

export const topupPurchases = pgTable(
  "topup_purchases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    paymentTransactionId: uuid("payment_transaction_id").references(() => paymentTransactions.id, { onDelete: "set null" }),
    bachsPaymentId: text("bachs_payment_id").unique(),
    bachsCheckoutId: text("bachs_checkout_id"),
    creditsGranted: integer("credits_granted").notNull(),
    creditsRemaining: integer("credits_remaining").notNull(),
    amountCents: integer("amount_cents").notNull(),
    currency: text("currency").notNull().default("USD"),
    purchasedAt: timestamp("purchased_at").defaultNow().notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    expiredProcessedAt: timestamp("expired_processed_at"),
    status: text("status").notNull().default("active"), // "active" | "depleted" | "expired" | "refunded"
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("topup_purchases_user_expiry_idx").on(t.userId, t.status, t.expiresAt),
  ]
);

export const trials = pgTable(
  "trials",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: integer("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    normalizedEmailHash: text("normalized_email_hash").notNull(),
    planSlug: text("plan_slug").notNull().default("growth"),
    status: text("status").notNull().default("active"), // "active" | "expired" | "converted" | "revoked"
    creditsGranted: integer("credits_granted").notNull().default(10),
    creditsRemaining: integer("credits_remaining").notNull().default(10),
    startedAt: timestamp("started_at").defaultNow().notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    endedAt: timestamp("ended_at"),
    convertedAt: timestamp("converted_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("trials_status_expires_idx").on(t.status, t.expiresAt),
    index("trials_email_hash_idx").on(t.normalizedEmailHash),
  ]
);

export const trialClaims = pgTable("trial_claims", {
  normalizedEmailHash: text("normalized_email_hash").primaryKey(),
  firstUserId: integer("first_user_id"),
  claimedAt: timestamp("claimed_at").defaultNow().notNull(),
});

export const creditBalances = pgTable("credit_balances", {
  userId: integer("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  monthlyCreditsLimit: integer("monthly_credits_limit").notNull().default(3),
  monthlyCreditsRemaining: integer("monthly_credits_remaining").notNull().default(3),
  monthlyPeriodStart: timestamp("monthly_period_start").notNull(),
  monthlyPeriodEnd: timestamp("monthly_period_end").notNull(),
  trialCreditsRemaining: integer("trial_credits_remaining").notNull().default(0),
  purchasedCreditsRemaining: integer("purchased_credits_remaining").notNull().default(0),
  reservedCredits: integer("reserved_credits").notNull().default(0),
  updatedAt: timestamp("updated_at").defaultNow().notNull().$onUpdate(() => new Date()),
});

export type TopupAllocation = { topupId: string; amount: number };

export const creditReservations = pgTable(
  "credit_reservations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    runId: uuid("run_id")
      .notNull()
      .unique()
      .references(() => leadRuns.id, { onDelete: "cascade" }),
    searchMode: leadRunMode("search_mode").notNull(),
    creditsReserved: integer("credits_reserved").notNull(),
    fromMonthly: integer("from_monthly").notNull().default(0),
    fromTrial: integer("from_trial").notNull().default(0),
    fromTopup: integer("from_topup").notNull().default(0),
    topupAllocations: jsonb("topup_allocations").$type<TopupAllocation[]>().notNull().default([]),
    creditsFinalized: integer("credits_finalized").notNull().default(0),
    creditsRefunded: integer("credits_refunded").notNull().default(0),
    status: text("status").notNull().default("reserved"), // "reserved" | "consumed" | "partially_refunded" | "refunded"
    refundReason: text("refund_reason"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    finalizedAt: timestamp("finalized_at"),
  },
  (t) => [index("credit_reservations_user_idx").on(t.userId, t.createdAt)]
);

export const creditLedgerEntries = pgTable(
  "credit_ledger_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    bucket: text("bucket").notNull(), // "monthly" | "trial" | "topup" | "admin"
    entryType: text("entry_type").notNull(),
    amount: integer("amount").notNull(),
    balanceAfter: integer("balance_after").notNull(),
    runId: uuid("run_id").references(() => leadRuns.id, { onDelete: "set null" }),
    reservationId: uuid("reservation_id").references(() => creditReservations.id, { onDelete: "set null" }),
    topupId: uuid("topup_id").references(() => topupPurchases.id, { onDelete: "set null" }),
    paymentTransactionId: uuid("payment_transaction_id").references(() => paymentTransactions.id, { onDelete: "set null" }),
    adminUserId: integer("admin_user_id").references(() => users.id, { onDelete: "set null" }),
    reason: text("reason").notNull(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("credit_ledger_user_created_idx").on(t.userId, t.createdAt)]
);

export const billingNotifications = pgTable(
  "billing_notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    eventType: text("event_type").notNull(),
    dedupeKey: text("dedupe_key").notNull().unique(),
    channel: text("channel").notNull().default("email"),
    status: text("status").notNull().default("pending"), // "pending" | "sent" | "failed" | "skipped"
    recipientEmail: text("recipient_email").notNull(),
    subject: text("subject").notNull(),
    errorMessage: text("error_message"),
    sentAt: timestamp("sent_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("billing_notifications_user_idx").on(t.userId, t.createdAt)]
);

export const runCostRecords = pgTable(
  "run_cost_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .unique()
      .references(() => leadRuns.id, { onDelete: "cascade" }),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    searchMode: leadRunMode("search_mode").notNull(),
    planSlug: text("plan_slug").notNull().default("free"),
    creditsReserved: integer("credits_reserved").notNull().default(0),
    creditsConsumed: integer("credits_consumed").notNull().default(0),
    aiModelNames: text("ai_model_names").array().notNull().default(sql`'{}'::text[]`),
    aiCalls: integer("ai_calls").notNull().default(0),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    tavilyCredits: integer("tavily_credits").notNull().default(0),
    hunterCredits: integer("hunter_credits").notNull().default(0),
    browserSteps: integer("browser_steps").notNull().default(0),
    browserDurationMs: integer("browser_duration_ms").notNull().default(0),
    retryCount: integer("retry_count").notNull().default(0),
    executionDurationMs: integer("execution_duration_ms").notNull().default(0),
    estimatedCostMicros: integer("estimated_cost_micros").notNull().default(0),
    leadsDiscovered: integer("leads_discovered").notNull().default(0),
    qualifiedLeads: integer("qualified_leads").notNull().default(0),
    runStatus: text("run_status").notNull(),
    failureReason: text("failure_reason"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("run_cost_records_user_created_idx").on(t.userId, t.createdAt),
    index("run_cost_records_mode_created_idx").on(t.searchMode, t.createdAt),
  ]
);

export const subscriptionEntitlementHistory = pgTable(
  "subscription_entitlement_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    previousPlan: text("previous_plan"),
    newPlan: text("new_plan").notNull(),
    previousState: text("previous_state"),
    newState: text("new_state").notNull(),
    source: text("source").notNull(),
    reason: text("reason").notNull(),
    actorUserId: integer("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("entitlement_history_user_created_idx").on(t.userId, t.createdAt)]
);

export const adminAuditLogs = pgTable(
  "admin_audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    adminUserId: integer("admin_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetUserId: integer("target_user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    reason: text("reason").notNull(),
    beforeState: jsonb("before_state").$type<Record<string, unknown>>(),
    afterState: jsonb("after_state").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("admin_audit_logs_target_created_idx").on(t.targetUserId, t.createdAt)]
);

export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    keyPrefix: text("key_prefix").notNull(),
    keyHash: text("key_hash").notNull().unique(),
    lastUsedAt: timestamp("last_used_at"),
    revokedAt: timestamp("revoked_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("api_keys_user_idx").on(t.userId)]
);

export const waitlistSubscribers = pgTable("waitlist_subscribers", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  status: text("status").notNull().default("pending"),
  consentAt: timestamp("consent_at").notNull(),
  confirmedAt: timestamp("confirmed_at"),
  source: text("source").notNull().default("landing_page"),
  confirmationTokenHash: text("confirmation_token_hash").unique(),
  confirmationExpiresAt: timestamp("confirmation_expires_at"),
  unsubscribeTokenHash: text("unsubscribe_token_hash").notNull().unique(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("waitlist_subscribers_email_unique").on(sql`lower(${t.email})`), index("waitlist_subscribers_status_created_idx").on(t.status, t.createdAt)]);

export const waitlistEmailDeliveries = pgTable("waitlist_email_deliveries", {
  id: uuid("id").primaryKey().defaultRandom(),
  subscriberId: uuid("subscriber_id").notNull().references(() => waitlistSubscribers.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  status: text("status").notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  nextAttemptAt: timestamp("next_attempt_at").defaultNow().notNull(),
  sentAt: timestamp("sent_at"),
  lastError: text("last_error"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("waitlist_email_deliveries_subscriber_kind_unique").on(t.subscriberId, t.kind), index("waitlist_email_deliveries_retry_idx").on(t.status, t.nextAttemptAt)]);

export const waitlistCampaigns = pgTable("waitlist_campaigns", {
  id: text("id").primaryKey(),
  status: text("status").notNull().default("queued"),
  startedByUserId: integer("started_by_user_id").notNull().references(() => users.id),
  startedAt: timestamp("started_at").defaultNow().notNull(),
  completedAt: timestamp("completed_at"),
});

export const waitlistRateLimits = pgTable("waitlist_rate_limits", {
  key: text("key").primaryKey(),
  windowStartedAt: timestamp("window_started_at").notNull(),
  attempts: integer("attempts").notNull().default(1),
});

/**
 * Shared fixed-window counters for every rate-limited route and server action.
 * The key is a salted SHA-256 digest (see lib/rate-limit.ts), so raw IP
 * addresses and email addresses are never persisted here.
 */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStartedAt: timestamp("window_started_at").notNull(),
  attempts: integer("attempts").notNull().default(1),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [index("rate_limits_window_idx").on(t.windowStartedAt)]);
/* ---------- Self-healing: dead letters for dependency-caused run failures ---------- */

/**
 * A lead run that failed because an outbound dependency was down (circuit open,
 * exhausted retries, watchdog timeout) is parked here so the lazy sweep in
 * lib/dead-letter.ts can replay it with backoff instead of the user losing the
 * run. Business/plan errors and user stops are never recorded.
 */
export const deadLetters = pgTable(
  "dead_letters",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // What kind of work failed; only "lead-run" today, kept for future kinds.
    kind: text("kind").notNull().default("lead-run"),
    // The failed run this replay derives from (audit trail; kept if the run row goes away).
    runId: uuid("run_id").references(() => leadRuns.id, { onDelete: "set null" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    mode: leadRunMode("mode").notNull(),
    evergreen: boolean("evergreen").notNull().default(false),
    // pending = replay owed (scheduled, in flight, or awaiting the new run's outcome);
    // replayed = the obligation was met (a run for this business succeeded);
    // abandoned = attempts exhausted, replay refused (quota/plan), or the user stopped it.
    status: text("status").notNull().default("pending"),
    // Replay dispatches already made toward max_attempts.
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    nextAttemptAt: timestamp("next_attempt_at").defaultNow().notNull(),
    lastError: text("last_error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("dead_letters_due_idx").on(t.status, t.nextAttemptAt), index("dead_letters_business_idx").on(t.businessId)]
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
export type SubscriptionPlanRow = typeof subscriptionPlans.$inferSelect;
export type SubscriptionRow = typeof subscriptions.$inferSelect;
export type PaymentTransaction = typeof paymentTransactions.$inferSelect;
export type TopupPurchase = typeof topupPurchases.$inferSelect;
export type TrialRow = typeof trials.$inferSelect;
export type CreditBalance = typeof creditBalances.$inferSelect;
export type CreditReservation = typeof creditReservations.$inferSelect;
export type CreditLedgerEntry = typeof creditLedgerEntries.$inferSelect;
export type RunCostRecord = typeof runCostRecords.$inferSelect;
export type ApiKeyRow = typeof apiKeys.$inferSelect;

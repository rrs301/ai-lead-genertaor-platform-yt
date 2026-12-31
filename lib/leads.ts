import "server-only";
import { and, count, desc, eq, gte, ilike, inArray, isNotNull, lt, or, sql, type SQL } from "drizzle-orm";
import { businesses, db, leadPlatform, leadRuns, leads, leadSchedules, type Lead, type LeadPlatform, type LeadRun, type LeadRunMode } from "@/db";
import {
  expireStaleLeadRuns,
  getUsage,
  leadCapFor,
  lockLeadQuota,
  type PlanTransaction,
} from "@/lib/plans";
import { reserveCreditsForRun } from "@/lib/credits";
import { sweepDeadLetters } from "@/lib/dead-letter";
import { EntitlementError, resolveUserEntitlements } from "@/lib/entitlements";
import { MAX_COMPUTER_TURNS, RUN_BUDGET_MS } from "@/lib/ai/lead-common";
import { getWorkspaceOwnerId } from "@/lib/workspaces";

export const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The business, if it belongs to this user. */
export async function getOwnedBusiness(userId: number, businessId: string | null | undefined) {
  if (typeof businessId !== "string" || !uuidRe.test(businessId)) return null;
  const ownerId = await getWorkspaceOwnerId(userId);
  const [row] = await db
    .select({ id: businesses.id, name: businesses.name, status: businesses.status })
    .from(businesses)
    .where(and(eq(businesses.id, businessId), eq(businesses.userId, ownerId)))
    .limit(1);
  return row ?? null;
}

export type LeadPreview = Pick<
  Lead,
  "id" | "platform" | "personName" | "username" | "role" | "company" | "reason" | "score" | "email" | "postUrl"
>;

const previewColumns = {
  id: leads.id,
  platform: leads.platform,
  personName: leads.personName,
  username: leads.username,
  role: leads.role,
  company: leads.company,
  reason: leads.reason,
  score: leads.score,
  email: leads.email,
  postUrl: leads.postUrl,
};

/** What the browser needs to show a run's status (plus the top 3 leads once it succeeded). */
export type RunStatus = Pick<
  LeadRun,
  | "id"
  | "businessId"
  | "status"
  | "currentStep"
  | "thinking"
  | "progress"
  | "leadsFound"
  | "hotLeads"
  | "emailsFound"
  | "error"
  | "sources"
  | "mode"
  | "needsHuman"
  | "humanReason"
  | "humanAction"
  | "turns"
  | "notice"
  | "leadCap"
  | "trigger"
> & {
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  /** When the run's 5-minute budget ends (for the "2:41 left" countdown). */
  deadlineAt: string | null;
  maxTurns: number;
  /** Deep run in phase 2: the cloud computer is being driven right now (shows the live preview). */
  computerLive: boolean;
  topLeads: LeadPreview[];
  /** Leads per source, once the run finished. */
  split: { web: number; computer: number } | null;
};

async function toRunStatus(run: LeadRun): Promise<RunStatus> {
  const done = run.status === "succeeded";
  const [topLeads, splitRows] = done
    ? await Promise.all([
        db.select(previewColumns).from(leads).where(eq(leads.runId, run.id)).orderBy(desc(leads.score)).limit(3),
        db.select({ source: leads.source, n: count() }).from(leads).where(eq(leads.runId, run.id)).groupBy(leads.source),
      ])
    : [[], []];
  return {
    id: run.id,
    businessId: run.businessId,
    status: run.status,
    currentStep: run.currentStep,
    thinking: run.thinking,
    progress: run.progress,
    leadsFound: run.leadsFound,
    hotLeads: run.hotLeads,
    emailsFound: run.emailsFound,
    error: run.error,
    sources: run.sources,
    mode: run.mode,
    needsHuman: run.needsHuman,
    humanReason: run.humanReason,
    humanAction: run.humanAction,
    turns: run.turns,
    notice: run.notice,
    leadCap: run.leadCap,
    trigger: run.trigger,
    createdAt: run.createdAt.toISOString(),
    startedAt: run.startedAt?.toISOString() ?? null,
    finishedAt: run.finishedAt?.toISOString() ?? null,
    deadlineAt: run.startedAt ? new Date(run.startedAt.getTime() + RUN_BUDGET_MS).toISOString() : null,
    maxTurns: MAX_COMPUTER_TURNS,
    computerLive: run.status === "running" && run.mode === "deep" && !!run.computerId,
    topLeads,
    split: done
      ? {
          web: splitRows.find((r) => r.source === "web")?.n ?? 0,
          computer: splitRows.find((r) => r.source === "computer")?.n ?? 0,
        }
      : null,
  };
}

/** A run, only if its business belongs to this user. */
export async function getRunForUser(userId: number, runId: string) {
  if (!uuidRe.test(runId)) return null;
  const ownerId = await getWorkspaceOwnerId(userId);
  const [row] = await db
    .select({ run: leadRuns })
    .from(leadRuns)
    .innerJoin(businesses, eq(businesses.id, leadRuns.businessId))
    .where(and(eq(leadRuns.id, runId), eq(businesses.userId, ownerId)))
    .limit(1);
  return row ? toRunStatus(row.run) : null;
}

/** The raw run row (with its business owner check) — server-side only, never sent as-is. */
export async function getOwnedRunRow(userId: number, runId: string) {
  if (!uuidRe.test(runId)) return null;
  const ownerId = await getWorkspaceOwnerId(userId);
  const [row] = await db
    .select({ run: leadRuns })
    .from(leadRuns)
    .innerJoin(businesses, eq(businesses.id, leadRuns.businessId))
    .where(and(eq(leadRuns.id, runId), eq(businesses.userId, ownerId)))
    .limit(1);
  return row?.run ?? null;
}

export async function getLatestRun(businessId: string) {
  await expireStaleLeadRuns(eq(leadRuns.businessId, businessId));
  // Lazy dead-letter sweep (Phase 4): replay owed runs whenever run state is read.
  await sweepDeadLetters().catch((e) => console.error("[dead-letter] sweep failed:", e));
  const [run] = await db
    .select()
    .from(leadRuns)
    .where(eq(leadRuns.businessId, businessId))
    .orderBy(desc(leadRuns.createdAt))
    .limit(1);
  return run ? toRunStatus(run) : null;
}

export async function getActiveRun(businessId: string, connection: typeof db | PlanTransaction = db) {
  await expireStaleLeadRuns(eq(leadRuns.businessId, businessId), connection);
  // Lazy dead-letter sweep (Phase 4). Only run it on the top-level connection:
  // running it inside a transaction that already holds the user lock re-enters
  // createLeadRun (lockLeadQuota) and deadlocks the request (Cloudflare 524).
  if (connection === db) {
    await sweepDeadLetters().catch((e) => console.error("[dead-letter] sweep failed:", e));
  }
  const [run] = await connection
    .select()
    .from(leadRuns)
    .where(and(eq(leadRuns.businessId, businessId), inArray(leadRuns.status, ["queued", "running"])))
    .orderBy(desc(leadRuns.createdAt))
    .limit(1);
  return run ?? null;
}

type CreateRunInput = {
  userId: number;
  businessId: string;
  mode: LeadRunMode;
  evergreen?: boolean;
  notice?: string;
} & ({ trigger: "manual"; scheduleId?: never } | { trigger: "schedule"; scheduleId: string });

export async function createLeadRun(input: CreateRunInput, transaction?: PlanTransaction) {
  const ownerId = await getWorkspaceOwnerId(input.userId);
  const create = async (tx: PlanTransaction) => {
    const { businessId, mode, evergreen = false, trigger, scheduleId, notice } = input;
    const userId = ownerId;
    await lockLeadQuota(tx, userId);
    const [business] = await tx.select({ status: businesses.status }).from(businesses)
      .where(and(eq(businesses.id, businessId), eq(businesses.userId, userId)));
    if (!business) return { kind: "missing" } as const;
    if (business.status !== "ready") return { kind: "not_ready" } as const;
    if (trigger === "schedule") {
      const [schedule] = await tx.select({ id: leadSchedules.id }).from(leadSchedules).where(and(
        eq(leadSchedules.id, scheduleId), eq(leadSchedules.userId, userId),
        eq(leadSchedules.businessId, businessId), eq(leadSchedules.enabled, true)
      ));
      if (!schedule) return { kind: "missing" } as const;
    }
    const active = await getActiveRun(businessId, tx);
    if (active) return { kind: "active", runId: active.id } as const;

    const now = new Date();
    const ent = await resolveUserEntitlements(userId, tx, now);
    if (trigger === "schedule" && !ent.limits.features.recurringSchedules) {
      return { kind: "forbidden", reason: "Recurring schedules require Starter or higher." } as const;
    }
    if (ent.paidFeaturesRestricted && trigger === "schedule") {
      return { kind: "forbidden", reason: "Your subscription payment is past due. Scheduled runs are paused." } as const;
    }

    const [run] = await tx.insert(leadRuns).values({
      userId,
      businessId,
      mode,
      evergreen,
      trigger,
      scheduleId,
      notice,
      createdAt: now,
      leadCap: ent.limits.maxLeadsPerSearch ?? leadCapFor(ent.effectivePlan),
      priority: ent.limits.features.priorityProcessing,
      planAtRun: ent.effectivePlan,
      currentStep: "Queued",
      thinking: "Reserving search credits…",
    }).returning({ id: leadRuns.id });

    try {
      const { reservation } = await reserveCreditsForRun(tx, {
        userId,
        runId: run.id,
        mode,
        now,
      });
      await tx
        .update(leadRuns)
        .set({
          creditsReserved: reservation.creditsReserved,
          thinking: "Getting ready…",
        })
        .where(eq(leadRuns.id, run.id));
      return { kind: "created", runId: run.id, creditsReserved: reservation.creditsReserved } as const;
    } catch (err) {
      // Remove the queued run if reservation failed (rolls back cleanly or deletes within tx)
      await tx.delete(leadRuns).where(eq(leadRuns.id, run.id));
      if (err instanceof EntitlementError) {
        const usage = await getUsage(userId, tx, now);
        if (err.code === "INSUFFICIENT_CREDITS") {
          return { kind: "quota", usage, message: err.message } as const;
        }
        return { kind: "forbidden", reason: err.message, code: err.code, usage } as const;
      }
      throw err;
    }
  };
  return transaction ? create(transaction) : db.transaction(create);
}

export async function listBusinessRuns(userId: number, businessId: string) {
  const ownerId = await getWorkspaceOwnerId(userId);
  return db.select({
    id: leadRuns.id, status: leadRuns.status, trigger: leadRuns.trigger, mode: leadRuns.mode,
    evergreen: leadRuns.evergreen, leadsFound: leadRuns.leadsFound, createdAt: leadRuns.createdAt,
  }).from(leadRuns).innerJoin(businesses, eq(businesses.id, leadRuns.businessId))
    .where(and(eq(leadRuns.businessId, businessId), eq(businesses.userId, ownerId)))
    .orderBy(desc(leadRuns.createdAt)).limit(10);
}

/* ---------- Dashboard ---------- */

export type DashboardRange = 7 | 30;

export type DashboardData = {
  hasRuns: boolean;
  range: DashboardRange;
  stats: { leadsFound: number; hotLeads: number; emailsFound: number; contacted: number };
  /** Change in each metric across the selected range vs. the range before it. */
  changes: { leadsFound: number; hotLeads: number; emailsFound: number; contacted: number };
  /** Per-day series for the sparklines, one entry per day of the selected range. */
  trend: { leads: number[]; hot: number[]; emails: number[]; contacted: number[] };
  /** Leads found during the range before this one (for the percent badge). */
  previousLeads: number;
  perDay: { date: string; label: string; leads: number }[];
  perPlatform: { platform: LeadPlatform; count: number; percent: number }[];
  recent: (LeadPreview & { createdAt: string })[];
};

type DayBucket = { leads: number; hot: number; emails: number; contacted: number };

const emptyBucket = (): DayBucket => ({ leads: 0, hot: 0, emails: 0, contacted: 0 });
const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

export async function getDashboardData(businessId: string, range: DashboardRange = 7): Promise<DashboardData> {
  const where = eq(leads.businessId, businessId);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const since = new Date(today);
  since.setDate(since.getDate() - (range - 1));
  const compareSince = new Date(since);
  compareSince.setDate(compareSince.getDate() - range);

  const [[totals], [runCount], ranged, platforms, recent] = await Promise.all([
    db
      .select({
        leadsFound: count(),
        hotLeads: sql<number>`count(*) filter (where ${leads.score} >= 80)`.mapWith(Number),
        emailsFound: sql<number>`count(*) filter (where ${leads.email} is not null)`.mapWith(Number),
        contacted: sql<number>`count(*) filter (where ${leads.outreachStatus} in ('contacted', 'replied', 'won') or ${leads.status} in ('contacted', 'replied'))`.mapWith(Number),
      })
      .from(leads)
      .where(where),
    db.select({ n: count() }).from(leadRuns).where(eq(leadRuns.businessId, businessId)),
    db
      .select({ createdAt: leads.createdAt, score: leads.score, email: leads.email, status: leads.status, outreachStatus: leads.outreachStatus })
      .from(leads)
      .where(and(where, gte(leads.createdAt, compareSince)))
      .limit(5000),
    db
      .select({ platform: leads.platform, count: count() })
      .from(leads)
      .where(where)
      .groupBy(leads.platform)
      .orderBy(desc(count())),
    db
      .select({ ...previewColumns, createdAt: leads.createdAt })
      .from(leads)
      .where(where)
      .orderBy(desc(leads.createdAt), desc(leads.score))
      .limit(5),
  ]);

  // Bucket by local calendar day, current range and the one before it.
  const current = new Map<string, DayBucket>();
  const previous = emptyBucket();
  for (const row of ranged) {
    const bucket = row.createdAt >= since ? (current.get(dayKey(row.createdAt)) ?? emptyBucket()) : previous;
    bucket.leads += 1;
    if (row.score >= 80) bucket.hot += 1;
    if (row.email) bucket.emails += 1;
    if (
      row.outreachStatus === "contacted" ||
      row.outreachStatus === "replied" ||
      row.outreachStatus === "won" ||
      row.status === "contacted" ||
      row.status === "replied"
    ) {
      bucket.contacted += 1;
    }
    current.set(dayKey(row.createdAt), bucket);
  }

  const days = Array.from({ length: range }, (_, index) => {
    const date = new Date(since);
    date.setDate(since.getDate() + index);
    return date;
  });
  const buckets = days.map((date) => current.get(dayKey(date)) ?? emptyBucket());

  const total = totals?.leadsFound ?? 0;
  const currentLeads = buckets.reduce((sum, bucket) => sum + bucket.leads, 0);

  return {
    hasRuns: (runCount?.n ?? 0) > 0,
    range,
    stats: {
      leadsFound: total,
      hotLeads: totals?.hotLeads ?? 0,
      emailsFound: totals?.emailsFound ?? 0,
      contacted: totals?.contacted ?? 0,
    },
    changes: {
      leadsFound: currentLeads - previous.leads,
      hotLeads: buckets.reduce((sum, bucket) => sum + bucket.hot, 0) - previous.hot,
      emailsFound: buckets.reduce((sum, bucket) => sum + bucket.emails, 0) - previous.emails,
      contacted: buckets.reduce((sum, bucket) => sum + bucket.contacted, 0) - previous.contacted,
    },
    trend: {
      leads: buckets.map((bucket) => bucket.leads),
      hot: buckets.map((bucket) => bucket.hot),
      emails: buckets.map((bucket) => bucket.emails),
      contacted: buckets.map((bucket) => bucket.contacted),
    },
    previousLeads: previous.leads,
    perDay: days.map((date, index) => ({
      date: date.toISOString().slice(0, 10),
      label: range === 7 ? date.toLocaleDateString("en-US", { weekday: "short" }) : String(date.getDate()),
      leads: buckets[index].leads,
    })),
    perPlatform: platforms.map((platform) => ({
      platform: platform.platform,
      count: platform.count,
      percent: total ? Math.round((platform.count / total) * 100) : 0,
    })),
    recent: recent.map((lead) => ({ ...lead, createdAt: lead.createdAt.toISOString() })),
  };
}

export type LeadFilterOptions = {
  query?: string;
  platform?: string;
  tier?: "hot" | "warm" | "cool";
  stage?: string;
  hasEmail?: boolean;
  evergreen?: boolean;
  /** Discovery age window. Freshness is about when we found the lead, not how evergreen the topic is. */
  freshness?: "today" | "7d" | "30d";
  page?: number;
  pageSize?: number;
};

/** Compact numbers for the Leads overview strip. One aggregate query, all real. */
export type LeadsOverview = {
  total: number;
  hot: number;
  /** Has a verified email and has not been contacted yet. */
  readyToContact: number;
  drafts: number;
  addedToday: number;
};

export async function getLeadsOverview(businessId: string): Promise<LeadsOverview> {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const [row] = await db
    .select({
      total: count(),
      hot: sql<number>`count(*) filter (where ${leads.score} >= 80)`.mapWith(Number),
      readyToContact: sql<number>`count(*) filter (where ${leads.email} is not null and ${leads.outreachStatus} in ('new', 'drafted'))`.mapWith(Number),
      drafts: sql<number>`count(*) filter (where ${leads.drafts} is not null)`.mapWith(Number),
      addedToday: sql<number>`count(*) filter (where ${gte(leads.createdAt, startOfToday)})`.mapWith(Number),
    })
    .from(leads)
    .where(eq(leads.businessId, businessId));
  return {
    total: row?.total ?? 0,
    hot: row?.hot ?? 0,
    readyToContact: row?.readyToContact ?? 0,
    drafts: row?.drafts ?? 0,
    addedToday: row?.addedToday ?? 0,
  };
}

const VALID_STAGES = new Set(["new", "drafted", "contacted", "replied", "won", "not_a_fit"]);

function buildLeadWhere(businessId: string, options: LeadFilterOptions): SQL {
  const filters: SQL[] = [eq(leads.businessId, businessId)];
  if (options.platform && (leadPlatform.enumValues as readonly string[]).includes(options.platform)) {
    filters.push(eq(leads.platform, options.platform as LeadPlatform));
  }
  if (options.tier === "hot") filters.push(gte(leads.score, 80));
  else if (options.tier === "warm") filters.push(and(gte(leads.score, 60), lt(leads.score, 80))!);
  else if (options.tier === "cool") filters.push(lt(leads.score, 60));

  if (options.stage && VALID_STAGES.has(options.stage)) {
    filters.push(eq(leads.outreachStatus, options.stage));
  }
  if (options.hasEmail) filters.push(isNotNull(leads.email));
  if (options.evergreen) filters.push(eq(leads.isEvergreen, true));
  if (options.freshness) {
    const since = new Date();
    if (options.freshness === "today") since.setHours(0, 0, 0, 0);
    else since.setDate(since.getDate() - (options.freshness === "7d" ? 7 : 30));
    filters.push(gte(leads.createdAt, since));
  }

  const search = options.query?.trim().slice(0, 120);
  if (search) {
    const term = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
    filters.push(
      or(
        ilike(leads.personName, term),
        ilike(leads.username, term),
        ilike(leads.company, term),
        ilike(leads.role, term),
        ilike(leads.reason, term),
        ilike(leads.postExcerpt, term),
        ilike(leads.email, term)
      )!
    );
  }
  return and(...filters)!;
}

export async function listFilteredLeads(businessId: string, options: LeadFilterOptions = {}) {
  const pageSize = Math.max(1, Math.min(100, options.pageSize ?? 30));
  const page = Math.max(1, Math.min(1_000, options.page ?? 1));
  const where = buildLeadWhere(businessId, options);
  const [rows, totalRows] = await Promise.all([
    db
      .select()
      .from(leads)
      .where(where)
      .orderBy(desc(leads.score), desc(leads.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ n: count() }).from(leads).where(where),
  ]);
  const total = totalRows[0]?.n ?? 0;
  return {
    rows,
    total,
    page,
    maxPage: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function exportLeadsForBusiness(businessId: string, options: Omit<LeadFilterOptions, "page" | "pageSize"> = {}) {
  const where = buildLeadWhere(businessId, options);
  return db
    .select()
    .from(leads)
    .where(where)
    .orderBy(desc(leads.score), desc(leads.createdAt))
    .limit(2_000);
}

/** Export exactly the rows the user selected (ownership checked by business). */
export async function exportLeadsByIds(businessId: string, ids: string[]) {
  const valid = ids.filter((id) => uuidRe.test(id)).slice(0, 500);
  if (!valid.length) return [];
  return db
    .select()
    .from(leads)
    .where(and(eq(leads.businessId, businessId), inArray(leads.id, valid)))
    .orderBy(desc(leads.score), desc(leads.createdAt))
    .limit(500);
}

export async function listLeads(businessId: string) {
  return db.select().from(leads).where(eq(leads.businessId, businessId)).orderBy(desc(leads.score), desc(leads.createdAt)).limit(500);
}

export async function listLeadsForRun(userId: number, runId: string) {
  const ownerId = await getWorkspaceOwnerId(userId);
  const rows = await db.select({ lead: leads }).from(leads)
    .innerJoin(businesses, eq(businesses.id, leads.businessId))
    .where(and(eq(leads.runId, runId), eq(businesses.userId, ownerId)))
    .orderBy(desc(leads.score));
  return rows.map(({ lead }) => lead);
}

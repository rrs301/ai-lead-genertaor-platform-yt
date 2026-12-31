import "server-only";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources/chat/completions";
import {
  businesses,
  db,
  leadRuns,
  leads,
  users,
  type Business,
  type LeadDrafts,
  type LeadPlatform,
  type LeadQuery,
  type LeadRun,
} from "@/db";
import { kimiConfig } from "@/lib/ai/kimi";
import { aiChat, resolveAiRoute, type AiChatParams } from "@/lib/ai/model-routing";
import { kimiJson } from "@/lib/ai/json";
import {
  SEARCH_TOOLS,
  cleanDomain,
  createToolContext,
  fetchPageTool,
  findEmail,
  hnUserProfile,
  runSearchTool,
  type SourceResult,
  type ToolArgs,
} from "@/lib/ai/tools";
import { clip, hostOf, isAiBudgetExceeded, isLoginWalled, limiter, createRunCost, type RunCost } from "@/lib/ai/tools/shared";
import { normalizeYouWebResults, youWebExtractTool, youWebResultsOf, youWebSearchTool } from "@/lib/ai/youcom/web-tools";
import { enqueueRunReplay, isReplayableFailure } from "@/lib/dead-letter";
import {
  HOT_SCORE,
  MAX_LEAD_AGE_DAYS,
  MIN_INTENT,
  recencyRule,
  today,
  businessBrief,
  createReporter,
  normalizeUrl,
  safeUrl,
  toPercent,
  words,
  type Reporter,
} from "@/lib/ai/lead-common";
import { releaseComputer, runDeepSearch } from "@/lib/ai/computer-agent";
import { platformOfUrl } from "@/lib/social-platforms";
import type { TargetSource } from "@/lib/targeting";
import { freeCapNotice, getUsage, type Plan } from "@/lib/plans";
import { DEEP_SEARCH_ENABLED } from "@/lib/plans-config";
import { EXECUTION_BUDGETS, persistRunCostRecord } from "@/lib/billing/costs";
import { sendBillingEmailOnce } from "@/lib/billing/emails";
import { settleRunReservation } from "@/lib/credits";
import { createLeadAlert, createRunAlert, deliverImmediateNotifications } from "@/lib/notifications";
import { syncRunLeadsToIntegrations } from "@/lib/integrations/pipeline";

/* ---------- Limits ---------- */

const MAX_PARALLEL_FETCHES = 5;
/**
 * Search turns are ~12 s each (one Kimi round trip) and only gather candidates, which are free
 * to qualify and expensive to miss. Few turns, many parallel tool calls per turn.
 */
const MAX_SEARCH_TURNS = 5;
/**
 * Candidate posts worth qualifying. Qualification is the cheap, high-yield phase (~1 lead per 6-8
 * posts, ~$0.014 per 5-post call); searching is the expensive one (~$0.008 per web search plus a
 * Kimi turn). Targeting 3x the lead cap made the search loop unreachable, so it always ran to its
 * deadline and most collected posts were never even read.
 */
const MAX_CANDIDATES = 60;
const DAY_MS = 86_400_000;

/** Soft deadlines (ms since start) per phase; the hard stop aborts everything at ~4 minutes. */
const BUDGET = { search: 60_000, enrich: 75_000, qualify: 180_000, email: 200_000, drafts: 225_000, hard: 240_000 };
/** Deep runs: the web phase is capped at ~90 s; the cloud computer gets the rest of the run budget. */
const DEEP_WEB_BUDGET = { search: 38_000, enrich: 46_000, qualify: 68_000, email: 76_000, drafts: 86_000, hard: 90_000 };
type Budget = typeof BUDGET;

const PLATFORM_PRIORITY: Record<LeadPlatform, number> = {
  reddit: 0,
  web: 1,
  x: 2,
  linkedin: 3,
  hackernews: 4,
  bluesky: 5,
  github: 6,
  instagram: 7,
  facebook: 8,
};

const PLATFORM_LABEL: Record<string, string> = {
  reddit_search: "Reddit",
  hn_search: "Hacker News",
  hn_thread: "Hacker News",
  bluesky_search: "Bluesky",
  github_search: "GitHub",
  web_search: "the web",
  x_search: "X",
  linkedin_search: "LinkedIn",
  instagram_search: "Instagram",
  facebook_search: "Facebook",
};
const QUICK_SOURCE_BY_TOOL: Record<string, LeadQuery["platform"]> = {
  reddit_search: "reddit",
  hn_search: "hackernews",
  hn_thread: "hackernews",
  bluesky_search: "bluesky",
  github_search: "github",
  web_search: "web",
  x_search: "x",
  linkedin_search: "linkedin",
  instagram_search: "instagram",
  facebook_search: "facebook",
};

/* ---------- Schemas (model output) ---------- */

const score = z.coerce.number().catch(0).transform((n) => Math.max(0, Math.min(100, Math.round(n))));
const optStr = z
  .unknown()
  .optional()
  .transform((v) => (typeof v === "string" && v.trim() && !/^(null|unknown|n\/a)$/i.test(v.trim()) ? v.trim() : null));

const QUICK_PLATFORMS = ["reddit", "hackernews", "bluesky", "github", "web", "x", "linkedin", "instagram", "facebook"] as const;
type QuickPlatform = (typeof QUICK_PLATFORMS)[number];

const planSchema = z.object({
  queries: z
    .array(
      z.object({
        query: z.string().trim().min(2).max(200),
        platform: z.enum(QUICK_PLATFORMS).catch("web"),
        site: optStr,
      })
    )
    .min(3),
});

const qualifyItemSchema = z.object({
  index: z.coerce.number().int(),
  isLead: z.unknown().optional().transform((v) => v === true || v === "true"),
  intentScore: score,
  fitScore: score,
  reason: z.string().trim().min(1).transform((s) => clip(s, 240)),
  personName: optStr,
  username: optStr,
  profileUrl: optStr,
  role: optStr,
  company: optStr,
  companyDomain: optStr,
  location: optStr,
  postExcerpt: optStr,
  postedAt: optStr,
});
const qualifyBatchSchema = z.object({ results: z.array(z.unknown()) });

const draftItemSchema = z.object({
  index: z.coerce.number().int(),
  replyComment: z.string().trim().min(1),
  directMessage: z.string().trim().min(1),
  coldEmail: z
    .object({ subject: z.string().trim().min(1), body: z.string().trim().min(1) })
    .nullish()
    .catch(null),
});
const draftBatchSchema = z.object({ drafts: z.array(z.unknown()) });

/* ---------- Helpers ---------- */

type Candidate = SourceResult & { key: string };

function sourceForUrl(url: string): TargetSource | null {
  const social = platformOfUrl(url);
  if (social) return social;
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host === "news.ycombinator.com" || host.endsWith(".ycombinator.com")) return "hackernews";
    if (host === "bsky.app" || host.endsWith(".bsky.app")) return "bluesky";
    if (host === "github.com" || host.endsWith(".github.com")) return "github";
  } catch {}
  return null;
}

function isSelectedSite(site: string | null | undefined, selectedSources: readonly TargetSource[]) {
  if (!site) return true;
  const source = sourceForUrl(/^https?:\/\//i.test(site) ? site : `https://${site}`);
  return !source || selectedSources.includes(source);
}

type SavedLead = {
  id: string;
  candidate: Candidate;
  personName: string | null;
  username: string | null;
  role: string | null;
  company: string | null;
  companyDomain: string | null;
  reason: string;
  score: number;
  email: string | null;
};

function parseDate(v?: string | null) {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) || t > Date.now() + DAY_MS ? null : new Date(t);
}

/** Deterministic plan used when the model's plan is unavailable. */
function fallbackPlan(b: Business): LeadQuery[] {
  const pains = b.idealCustomerProfile?.painPoints ?? [];
  const enabled = b.targetingPreferences.sources.filter((s): s is QuickPlatform => QUICK_PLATFORMS.includes(s as QuickPlatform));
  const seeds = [...new Set([
    ...b.keywords.slice(0, 6),
    ...pains.slice(0, 4),
    ...b.competitors.slice(0, 3).map((c) => `alternative to ${c}`),
    ...b.targetingPreferences.buyerRoles.slice(0, 2).map((r) => `${r} looking for ${b.industry || b.name}`),
    `recommend a ${b.industry || b.name} tool`,
  ].map((s) => s.trim()).filter((s) => s.length >= 2))];
  if (!enabled.length) return [];
  return seeds.slice(0, 16).map((query, index) => ({ query, platform: enabled[index % enabled.length] }));
}

const PLAN_TOOL: Record<LeadQuery["platform"], string> = {
  reddit: "reddit_search",
  hackernews: "hn_search",
  bluesky: "bluesky_search",
  github: "github_search",
  web: "web_search",
  x: "x_search",
  linkedin: "linkedin_search",
  instagram: "instagram_search",
  facebook: "facebook_search",
};

function friendlyError(err: unknown) {
  const e = err as { status?: number; message?: string; name?: string };
  if (e?.status === 401) return "The AI provider rejected the API key.";
  if (e?.status === 429) return "The AI provider is rate-limiting requests. Please try again in a minute.";
  if (typeof e?.status === "number" && e.status >= 500) return "The AI provider is having issues. Please try again.";
  if (/REQUESTY_API_KEY/.test(e?.message ?? "")) return "The AI agent is not configured (REQUESTY_API_KEY missing).";
  return clip(e?.message || "Lead generation failed unexpectedly.", 300);
}

/* ---------- Main ---------- */

export type LeadAgentResult = { status: "succeeded" | "failed" | "skipped"; leadsFound: number; error?: string; cost?: RunCost };

/**
 * Runs the lead agent for a queued run. Safe to call more than once for the same run
 * (CloudHike delivery is at-least-once): only a "queued" run is claimed.
 * Always leaves the run as succeeded or failed.
 */
export async function runLeadAgent(runId: string): Promise<LeadAgentResult> {
  const [claimed] = await db
    .update(leadRuns)
    .set({ status: "running", startedAt: new Date(), progress: 1, currentStep: "Starting agent", thinking: "Warming up…", error: null })
    .where(and(eq(leadRuns.id, runId), eq(leadRuns.status, "queued")))
    .returning();

  if (!claimed) {
    const [existing] = await db.select({ leadsFound: leadRuns.leadsFound }).from(leadRuns).where(eq(leadRuns.id, runId)).limit(1);
    console.log(`[lead-agent] runId=${runId} skipped (not queued) leadsFound=${existing?.leadsFound ?? 0}`);
    return { status: "skipped", leadsFound: existing?.leadsFound ?? 0 };
  }
  console.log(`[lead-agent] runId=${runId} claimed mode=${claimed.mode} trigger=${claimed.trigger}`);

  // Deep search is paused for launch: a queued deep run executes as quick-only
  // (web phase, no cloud computer) and settlement refunds the deep surcharge.
  const deep = claimed.mode === "deep" && DEEP_SEARCH_ENABLED;
  const leadCap = claimed.leadCap ?? 5;
  const budgetLimits = deep ? EXECUTION_BUDGETS.deep : EXECUTION_BUDGETS.quick;
  const runStartedMs = Date.now();
  const deadline = runStartedMs + budgetLimits.maxDurationMs;
  const cost = createRunCost({
    maxAiCalls: budgetLimits.maxAiCalls,
    maxInputTokens: budgetLimits.maxInputTokens,
    maxOutputTokens: budgetLimits.maxOutputTokens,
    maxHunterCredits: budgetLimits.maxHunterCredits,
    maxYouSearchCredits: budgetLimits.maxYouSearchCredits,
    maxYouExtractCredits: budgetLimits.maxYouExtractCredits,
  });
  const { state, phase, report, flush } = createReporter(runId);
  const hardStop = AbortSignal.timeout(deep ? DEEP_WEB_BUDGET.hard : BUDGET.hard);
  // Poll stopRequested so an explicit stop halts the web pipeline promptly
  // (the computer phase already polls it each turn).
  const stopController = new AbortController();
  const pipelineSignal = AbortSignal.any([hardStop, stopController.signal]);
  const stopPoller = setInterval(() => {
    db.select({ stopRequested: leadRuns.stopRequested })
      .from(leadRuns)
      .where(eq(leadRuns.id, runId))
      .limit(1)
      .then(([row]) => {
        if (row?.stopRequested && !stopController.signal.aborted) {
          stopController.abort(new Error("Run stopped by user."));
        }
      })
      .catch(() => {});
  }, 5_000);
  stopPoller.unref?.();
  let computerUserId: number | null = null;
  let deepComputerUsed = false;

  try {
    if (claimed.stopRequested) throw new Error("Run stopped by user.");
    if (claimed.userId) {
      const [ownerRow] = await db.select({ suspendedAt: users.suspendedAt }).from(users).where(eq(users.id, claimed.userId)).limit(1);
      if (ownerRow?.suspendedAt) throw new Error("Account suspended.");
    }
    const [business] = await db.select().from(businesses).where(eq(businesses.id, claimed.businessId)).limit(1);
    if (!business) throw new Error("This business no longer exists.");
    kimiConfig(); // throws early if the key is missing

    let notice = claimed.notice;
    if (!deep) {
      await agentPipeline(claimed, business, { report, state, signal: pipelineSignal, leadCap, budget: BUDGET, cost });
    } else {
      /* Phase 1 — public web (≤ ~90 s), mapped to 0-30 % progress. */
      phase.map = (p) => p * 0.3;
      phase.step = "Searching the public web…";
      let webError: unknown = null;
      try {
        await agentPipeline(claimed, business, { report, state, signal: pipelineSignal, leadCap, budget: DEEP_WEB_BUDGET, cost });
      } catch (err) {
        // Hitting the 90 s cap is expected — keep what was saved and move on.
        if (!hardStop.aborted) {
          webError = err;
          console.warn("[lead-agent] deep run: web phase failed, continuing with the computer:", (err as Error).message);
        }
      }

      /* Phase 2 — cloud computer with the remaining time (30-99 %). */
      phase.map = (p) => p;
      phase.step = null;
      if (state.leadsFound < leadCap) {
        const deepResult = await runDeepSearch(runId, { business, reporter: { state, phase, report, flush }, deadline, leadCap, cost });
        if (deepResult.computerUsed) {
          computerUserId = business.userId;
          deepComputerUsed = true;
        }
        notice = deepResult.notice ?? notice;
        if (!state.leadsFound) {
          if (deepResult.error) throw deepResult.error;
          if (webError && !deepResult.computerUsed) throw webError;
        }
      }
    }

    if (claimed.leadCap !== null && state.leadsFound >= leadCap) {
      notice = [notice, freeCapNotice(leadCap, (claimed.planAtRun as Plan) || "free")].filter(Boolean).join(" ");
    }
    await flush();

    const settlement = await settleRunReservation(runId, {
      status: "succeeded",
      mode: claimed.mode,
      leadsFound: state.leadsFound,
      deepComputerUsed,
      stopRequested: stopController.signal.aborted,
    });
    if (settlement.creditsRefunded > 0 && claimed.mode === "deep" && !deepComputerUsed) {
      notice = [notice, `Refunded ${settlement.creditsRefunded} deep-search credits because the cloud browser phase did not run.`]
        .filter(Boolean)
        .join(" ");
    }

    await db
      .update(leadRuns)
      .set({
        status: "succeeded",
        progress: 100,
        currentStep: state.leadsFound ? `Done — ${state.leadsFound} lead${state.leadsFound === 1 ? "" : "s"} found` : "Done — no strong leads this time",
        thinking: null,
        needsHuman: false,
        notice,
        leadsFound: state.leadsFound,
        hotLeads: state.hotLeads,
        emailsFound: state.emailsFound,
        creditsConsumed: settlement.creditsConsumed,
        finishedAt: new Date(),
      })
      .where(and(eq(leadRuns.id, runId), eq(leadRuns.status, "running")));

    await persistRunCostRecord({
      runId,
      userId: claimed.userId ?? null,
      businessId: claimed.businessId,
      searchMode: claimed.mode,
      planSlug: claimed.planAtRun || "free",
      creditsReserved: claimed.creditsReserved,
      creditsConsumed: settlement.creditsConsumed,
      cost,
      executionDurationMs: Date.now() - runStartedMs,
      leadsDiscovered: state.leadsFound,
      qualifiedLeads: state.leadsFound,
      runStatus: "succeeded",
    }).catch((e) => console.error("[cost] Failed to persist run cost:", e));

    if (claimed.userId) {
      await createRunAlert(runId, "succeeded").catch((error) => console.error("[notifications] Could not create run alert:", error));
      await deliverImmediateNotifications(claimed.userId).catch((error) => console.error("[notifications] Could not send immediate alerts:", error));
      if (state.leadsFound > 0) {
        await syncRunLeadsToIntegrations(runId, claimed.userId).catch((error) => console.error("[integrations] Could not sync run leads:", error));
      }
      // Send low/exhausted credit alerts when balance crosses threshold
      const updatedUsage = await getUsage(claimed.userId).catch(() => null);
      if (updatedUsage) {
        if (updatedUsage.creditsRemaining === 0) {
          await sendBillingEmailOnce({
            userId: claimed.userId,
            dedupeKey: `email:credits-exhausted:${claimed.userId}:${updatedUsage.resetsAt.slice(0, 10)}`,
            event: { type: "credits_exhausted", resetsAt: new Date(updatedUsage.resetsAt) },
          }).catch(() => {});
        } else if (updatedUsage.creditsRemaining <= 2 && updatedUsage.monthlyLimit > 3) {
          await sendBillingEmailOnce({
            userId: claimed.userId,
            dedupeKey: `email:credits-low:${claimed.userId}:${updatedUsage.resetsAt.slice(0, 10)}`,
            event: {
              type: "credits_running_low",
              creditsRemaining: updatedUsage.creditsRemaining,
              monthlyLimit: updatedUsage.monthlyLimit,
            },
          }).catch(() => {});
        }
      }
    }
    console.log("[cost] run", runId, "mode", claimed.mode, JSON.stringify(cost));
    // One structured terminal line: duration is measured from the claim, so the
    // claim → finish span is greppable per runId in Vercel logs.
    console.log(
      `[lead-agent] runId=${runId} status=succeeded mode=${claimed.mode} durationMs=${Date.now() - runStartedMs} leadsFound=${state.leadsFound}`,
    );
    return { status: "succeeded", leadsFound: state.leadsFound, cost };
  } catch (err) {
    console.error("[lead-agent] run failed:", err);
    const error = friendlyError(err);
    await flush();

    const [latestRunRow] = await db
      .select({ stopRequested: leadRuns.stopRequested })
      .from(leadRuns)
      .where(eq(leadRuns.id, runId))
      .limit(1);

    const settlement = await settleRunReservation(runId, {
      status: "failed",
      mode: claimed.mode,
      leadsFound: state.leadsFound,
      deepComputerUsed,
      stopRequested: latestRunRow?.stopRequested ?? false,
      failureReason: error,
    }).catch(() => ({ creditsConsumed: 0, creditsRefunded: 0 }));

    await db
      .update(leadRuns)
      .set({
        status: "failed",
        error,
        thinking: null,
        needsHuman: false,
        currentStep: "Failed",
        leadsFound: state.leadsFound,
        hotLeads: state.hotLeads,
        emailsFound: state.emailsFound,
        creditsConsumed: settlement.creditsConsumed,
        finishedAt: new Date(),
      })
      .where(eq(leadRuns.id, runId))
      .catch((e) => console.error("[lead-agent] could not mark run failed:", e));

    await persistRunCostRecord({
      runId,
      userId: claimed.userId ?? null,
      businessId: claimed.businessId,
      searchMode: claimed.mode,
      planSlug: claimed.planAtRun || "free",
      creditsReserved: claimed.creditsReserved,
      creditsConsumed: settlement.creditsConsumed,
      cost,
      executionDurationMs: Date.now() - runStartedMs,
      leadsDiscovered: state.leadsFound,
      qualifiedLeads: state.leadsFound,
      runStatus: "failed",
      failureReason: error,
    }).catch((e) => console.error("[cost] Failed to persist failed run cost:", e));

    if (claimed.userId) {
      await createRunAlert(runId, "failed", error).catch((e) => console.error("[notifications] Could not create failed run alert:", e));
      await deliverImmediateNotifications(claimed.userId).catch((e) => console.error("[notifications] Could not send immediate alerts:", e));
    }

    // Phase 4: dependency-caused failures are parked for automatic replay
    // (never user stops or business errors — see isReplayableFailure).
    if (claimed.userId && !latestRunRow?.stopRequested && isReplayableFailure(err)) {
      await enqueueRunReplay({
        runId,
        target: { userId: claimed.userId, businessId: claimed.businessId, mode: claimed.mode, evergreen: claimed.evergreen },
        error: err,
      });
    }

    console.log("[cost] run", runId, "mode", claimed.mode, "FAILED", JSON.stringify(cost));
    console.log(
      `[lead-agent] runId=${runId} status=failed mode=${claimed.mode} durationMs=${Date.now() - runStartedMs} leadsFound=${state.leadsFound} error=${error}`,
    );
    return { status: "failed", leadsFound: state.leadsFound, error, cost };
  } finally {
    clearInterval(stopPoller);
    // Stop the computer to save credits (unless the user is watching it on the Connect page).
    if (computerUserId != null) await releaseComputer(computerUserId);
  }
}

type PipelineCtx = {
  report: Reporter["report"];
  state: Reporter["state"];
  signal: AbortSignal;
  budget: Budget;
  leadCap: number;
  cost: RunCost;
};

async function agentPipeline(run: LeadRun, business: Business, { report, state, signal, budget, leadCap, cost }: PipelineCtx) {
  const started = Date.now();
  const elapsed = () => Date.now() - started;
  const before = (phase: keyof Budget) => elapsed() < budget[phase] && !signal.aborted;
  const evergreen = run.evergreen === true;
  const maxWebSearches = budget === DEEP_WEB_BUDGET ? 10 : leadCap <= 10 ? 8 : 14;
  const tools = createToolContext(signal, maxWebSearches, evergreen, cost);
  const brief = businessBrief(business);
  const enabledSources = business.targetingPreferences.sources.filter((s): s is QuickPlatform =>
    QUICK_PLATFORMS.includes(s as QuickPlatform)
  );
  const searchTools = SEARCH_TOOLS.filter((tool) => {
    const name = tool.function.name;
    const source = QUICK_SOURCE_BY_TOOL[name];
    return !source || enabledSources.includes(source);
  });
  const candidateTarget = Math.min(MAX_CANDIDATES, Math.max(24, leadCap * 2));
  const ownHost = hostOf(business.website);
  const competitorSlugs = business.competitors
    .map((c) => c.toLowerCase().replace(/[^a-z0-9]/g, ""))
    .filter((s) => s.length >= 4);
  const excludedTerms = business.targetingPreferences.excludeTerms.map((term) => term.toLocaleLowerCase());

  function isRelevantQuickResult(r: SourceResult) {
    const source = sourceForUrl(r.url);
    if (source && !business.targetingPreferences.sources.includes(source)) return false;
    if (r.platform === "web" && !business.targetingPreferences.sources.includes("web")) {
      // Social discovery in quick mode uses web search + site filters; allow selected social hosts.
      if (!source || !["x", "linkedin", "instagram", "facebook"].includes(source)) return false;
    }
    return true;
  }

  // Leads we already have for this business (earlier runs) — never re-qualify them.
  const existing = await db
    .select({ postUrl: leads.postUrl, profileUrl: leads.profileUrl })
    .from(leads)
    .where(eq(leads.businessId, business.id));
  const seenPosts = new Set(existing.map((l) => normalizeUrl(l.postUrl)));
  const seenProfiles = new Set(existing.map((l) => l.profileUrl).filter(Boolean).map((u) => normalizeUrl(u!)));

  /* 1. Plan queries ------------------------------------------------------------------------- */
  await report({ step: "Planning search queries", thinking: `Thinking about where people who need ${business.name} hang out…`, progress: 3 });

  let plan: LeadQuery[] = [];
  let kimiError: unknown = null;
  try {
    const plannerPrompt = evergreen
      ? `You plan Evergreen SEO lead searches for a business. Write 8-12 short search queries designed to surface high-ranking comparison, review, Q&A, and community threads that appear in search results when buyers compare tools or ask for recommendations ("best <category> tool", "<competitor> alternative", "<competitor> vs"). Use ONLY these allowed sources: ${enabledSources.join(", ")}.
Distribute queries across your enabled sources (max 2-3 queries for reddit and 2 for hackernews) and dedicate explicit "web" queries (with site=null for broad discovery across Quora, G2, Capterra, Indie Hackers, Product Hunt, Stack Exchange, and niche forums—never waste a separate query per single site unless essential).
Focus on durable comparison and buying-intent questions people keep finding via search engines.
Queries must be 2-8 words, no quotes or boolean operators, no hashtags.
Reply with ONLY JSON: {"queries":[{"query":string,"platform":"reddit"|"hackernews"|"bluesky"|"github"|"web"|"x"|"linkedin"|"instagram"|"facebook","site":string|null}]}`
      : `You plan lead searches for a business. Write 8-12 short search queries that real potential buyers would type or post, following the user-selected targeting in the business brief. Use ONLY these allowed sources: ${enabledSources.join(", ")}. Cover the selected buying signals and relevant buyer roles:
- pain-point complaints in first person ("our cold emails keep bouncing")
- "alternative to <competitor>" / "<competitor> too expensive"
- recommendation requests ("recommend a tool for …", "what do you use for …")
- hiring signals that imply the need (e.g. "hiring SDR" for a sales tool)
Distribute queries across all enabled sources (cap reddit at 2-3 queries and hackernews at 2 queries so they do not crowd out web and other platforms). Include dedicated "web" queries with site=null so open-web search reaches Q&A sites (Quora, Stack Exchange), review/comparison sites (G2, Capterra, Trustpilot), indie/startup communities (Indie Hackers, Product Hunt), niche forums, and blogs—only set "site" when a single specific domain is truly necessary. Use platform "x", "linkedin", "instagram", or "facebook" when selected.
Queries must be 2-8 words, no quotes or boolean operators, no hashtags.
Reply with ONLY JSON: {"queries":[{"query":string,"platform":"reddit"|"hackernews"|"bluesky"|"github"|"web"|"x"|"linkedin"|"instagram"|"facebook","site":string|null}]}`;
    const result = await kimiJson(
      planSchema,
      plannerPrompt,
      brief,
      { signal, maxTokens: 4_000, cost, task: "search-intelligence" }
    );
    if (result) plan = result.queries
      .map((q) => {
        const site = q.site?.trim().toLowerCase() ?? "";
        if (q.platform === "web" && /(?:^|\.)ycombinator\.com$/.test(site)) {
          return { query: q.query, platform: "hackernews" as const, site: null };
        }
        return { query: q.query, platform: q.platform, site: q.site };
      })
      .filter((q) => enabledSources.includes(q.platform) && isSelectedSite(q.site, business.targetingPreferences.sources))
      .slice(0, 12);
  } catch (err) {
    if (signal.aborted) throw err;
    kimiError = err;
    console.warn("[lead-agent] planning failed, using fallback plan:", (err as Error).message);
  }
  if (plan.length < 3) plan = fallbackPlan(business);
  if (!plan.length) throw new Error("Choose at least one public source for lead search in your targeting settings.");
  plan.sort((a, b) => PLATFORM_PRIORITY[a.platform] - PLATFORM_PRIORITY[b.platform]);

  const sourceLabel = (p: LeadQuery["platform"]) => ({ hackernews: "Hacker News", web: "the web", github: "GitHub", bluesky: "Bluesky", reddit: "Reddit", x: "X", linkedin: "LinkedIn", instagram: "Instagram", facebook: "Facebook" }[p]);
  const plannedSourceLabels = [...new Set(plan.map((q) => sourceLabel(q.platform)))];
  const sources = new Set<string>();
  await report({ queries: plan, progress: 8, thinking: `Planned ${plan.length} searches across ${plannedSourceLabels.join(", ")}` });

  /* 2. Search (tool-calling loop) ----------------------------------------------------------- */
  const pool = new Map<string, Candidate>();
  const poolCountByPlatform = new Map<LeadPlatform, number>();
  const perPlatformCap =
    enabledSources.length <= 1
      ? candidateTarget
      : Math.max(8, Math.ceil(candidateTarget / Math.min(enabledSources.length, 4)));
  const executed = new Set<string>();
  const executedPlatforms = new Set<QuickPlatform>();

  const addResults = (results: SourceResult[]) => {
    let added = 0;
    for (const r of results) {
      if (!isRelevantQuickResult(r)) continue;
      const key = normalizeUrl(r.url);
      if (!key || pool.has(key)) continue;
      const count = poolCountByPlatform.get(r.platform) ?? 0;
      if (count >= perPlatformCap) continue;
      pool.set(key, { ...r, key });
      poolCountByPlatform.set(r.platform, count + 1);
      added++;
    }
    return added;
  };

  const runTool = async (name: string, args: ToolArgs) => {
    const source = QUICK_SOURCE_BY_TOOL[name];
    if (source && !enabledSources.includes(source)) return [];
    if (source) executedPlatforms.add(source);
    if (name === "fetch_page" && args.url) {
      const pageSource = sourceForUrl(args.url);
      if ((pageSource && !business.targetingPreferences.sources.includes(pageSource)) || (!pageSource && !business.targetingPreferences.sources.includes("web"))) return [];
    }
    const label = PLATFORM_LABEL[name];
    if (label) sources.add(label === "the web" ? "web" : label);
    const query = String(args.query ?? "").trim();
    const site = String(args.site ?? "").trim();
    executed.add(`${name}:${query.toLowerCase()}:${site.toLowerCase()}`);
    const results = await runSearchTool(tools, name, args);
    if (name === "fetch_page") {
      const page = results[0];
      const hit = page && pool.get(normalizeUrl(String(args.url)));
      if (hit && page.text.length > hit.text.length) {
        hit.text = clip(page.text, 4000);
        hit.author ??= page.author;
        hit.postedAt ??= page.postedAt;
      }
    } else {
      addResults(results);
    }
    return results;
  };

  const describe = (name: string, args: ToolArgs) => {
    const siteLabel = args.site || (args.sites?.length ? args.sites.slice(0, 3).join(", ") : "");
    return name === "fetch_page"
      ? `Reading ${hostOf(String(args.url))} thread…`
      : name === "hn_thread"
        ? `Reading HN thread #${args.itemId}…`
        : name === "reddit_search" && args.subreddit
          ? `Searching r/${args.subreddit} for "${args.query}"…`
          : `Searching ${PLATFORM_LABEL[name] ?? "the web"} for "${args.query}"${siteLabel ? ` on ${siteLabel}` : ""}…`;
  };

  await report({ step: `Searching ${plannedSourceLabels.join(", ")}`, progress: 10 });

  let searchCompleted = false;
  try {
    await searchLoop();
    searchCompleted = true;
  } catch (err) {
    if (signal.aborted) throw err;
    kimiError ??= err;
    console.warn("[lead-agent] search loop stopped early:", (err as Error).message);
  }

  async function searchLoop() {
    // The router's built-in web tools are opt-in and only declared when the search
    // task actually routes to You.com (prepareParams strips them on other providers).
    const route = resolveAiRoute("search-intelligence");
    const youWebTools = route.provider === "youcom" && process.env.YOUCOM_WEB_TOOLS === "true";
    const searchCreditsLeft = () => !cost || cost.youSearchCredits < (cost.maxYouSearchCredits ?? Number.POSITIVE_INFINITY);
    const routerWebTools = (): ChatCompletionTool[] => {
      if (!youWebTools || !searchCreditsLeft()) return [];
      // The documented router tool shapes are narrower than the SDK's union type;
      // they are only sent to the You.com route (stripped for Requesty).
      const toolsOut: ChatCompletionTool[] = [
        youWebSearchTool({
          max_search_rounds: 3,
          count: 10,
          ...(evergreen ? {} : { freshness: "month" }),
        }) as unknown as ChatCompletionTool,
      ];
      const extractRoom = (cost?.maxYouExtractCredits ?? 0) - (cost?.youExtractCredits ?? 0);
      if (!cost || extractRoom > 0) {
        toolsOut.push(youWebExtractTool({ formats: ["markdown"] }) as unknown as ChatCompletionTool);
      }
      return toolsOut;
    };
    const messages: ChatCompletionMessageParam[] = [
      {
        role: "system",
        content: `You are Flowmuse, a lead-search agent. Your job right now is ONLY to gather candidate posts from diverse public sources where a real person may need the business below. Do not qualify or reply.
Rules:
- Run the planned queries across ALL selected sources in parallel—do not focus only on Reddit and Hacker News.
- Available search sources: ${enabledSources.join(", ")}. Use only the tools provided for these sources.
- Credit discipline: web_search, x_search, linkedin_search, instagram_search, and facebook_search share a strict budget of ${tools.maxWebSearches} calls per run. Free direct tools (reddit_search, hn_search, bluesky_search, github_search) cost zero web credits.
- Make every web_search call count: leave site/sites empty for broad open-web discovery across forums, Q&A, review sites, and blogs (Reddit and HN are excluded automatically), or pass up to 5 domains in "sites" in a single call instead of burning 1 call per domain.
- Social platforms X, LinkedIn, Instagram, and Facebook are searched via their dedicated tools (1 web call each). Run 1-2 high-signal queries per selected social platform rather than repeating low-yield variants.
- ${evergreen ? "Evergreen SEO mode: older high-intent threads across Quora, G2, Capterra, Indie Hackers, Product Hunt, Stack Exchange, niche forums, Reddit, and Hacker News that rank in search engines are valuable — do NOT restrict searches to the last 30 days." : `Only posts from the last ${MAX_LEAD_AGE_DAYS} days matter: use timeframe "month" (or "week") on reddit_search, and add words like "${new Date().getFullYear()}" to web/social queries when it helps find fresh posts.`}
- If a query returns nothing useful, try a shorter or rephrased version within a selected source.
- For Hacker News: ALWAYS use hn_search and hn_thread (never web_search with site:news.ycombinator.com). When hn_search returns a promising story with comments, use hn_thread with its item ID to read the full comment thread — commenters often reveal buying intent, pain points and tool needs.
- Use fetch_page only for a few promising selected-source results whose snippet is too short to judge. Do not fetch login-walled pages that cannot be read publicly.
${youWebTools ? "- A router built-in web_search/web_extract is also available: prefer the built-in web_search for broad open-web queries (it returns ranked, cited results), use web_extract to read at most a couple of promising pages, never repeat a query you already ran, and keep the total number of built-in searches low." : ""}
- Before each set of tool calls, write ONE short present-tense sentence (max 15 words) saying what you are doing, e.g. "Searching web forums and Bluesky for founders comparing CRM alternatives".
- Front-load: in your FIRST two turns fire every planned query you can, several tool calls per turn — they run in parallel. Do not spend a turn on a single search.
- Call finish_search as soon as you have balanced coverage across your selected sources (~${candidateTarget} candidates total, or earlier once multiple sources have solid hits). Candidates are cheap to qualify but useless if you stop gathering at one source, so keep turns few and wide.
Search ONLY the selected sources listed in the business brief. If a selected source has no useful results, do not substitute another source. Public data only: never log in anywhere and never post anything.`,
      },
      {
        role: "user",
        content: `${brief}\n\nPlanned queries:\n${plan.map((q, i) => `${i + 1}. [${q.platform}${q.site ? ` site:${q.site}` : ""}] ${q.query}`).join("\n")}`,
      },
    ];

    for (
      let turn = 0;
      turn < MAX_SEARCH_TURNS && before("search") && pool.size < candidateTarget && !isAiBudgetExceeded(cost) && searchCreditsLeft();
      turn++
    ) {
      const params: AiChatParams = {
        messages,
        tools: [...searchTools, ...routerWebTools()],
        tool_choice: "auto",
        max_tokens: 4_000,
      };
      const res = await aiChat("search-intelligence", params, { signal, cost });

      // Results the router ran server-side (built-in web tools): billed searches are
      // counted at full price, the shared run budget is clamped, and every source with
      // its citation flows into the candidate pool like any other search result.
      const web = youWebResultsOf(res);
      if (web) {
        const searches = (web.searches ?? []).length;
        const extractUrls = (web.extracts ?? []).reduce((n, e) => n + (e.urls?.length ?? e.pages?.length ?? 0), 0);
        if (searches || extractUrls) {
          if (cost) {
            cost.youSearchCredits += searches;
            cost.youExtractCredits += extractUrls;
          }
          tools.webSearches = Math.min(tools.maxWebSearches, tools.webSearches + searches);
          const { sources: webSources, evidence } = normalizeYouWebResults(web);
          addResults(webSources.filter(isRelevantQuickResult));
          if (evidence.length) {
            console.log(
              `[lead-agent] youcom web evidence runId=${run.id} ` +
                evidence.map((e) => `[${e.citation}] ${e.kind} ${e.url}`).join(" | ")
            );
          }
        }
      }

      const message = res.choices[0]?.message;
      if (!message) break;

      const calls = (message.tool_calls ?? []).filter((c) => c.type === "function");
      if (!calls.length || calls.some((c) => c.function.name === "finish_search")) break;
      messages.push(message as ChatCompletionMessageParam);

      const note = message.content?.trim().split("\n")[0];
      const parsed = calls.map((c) => {
        let args: ToolArgs = {};
        try {
          args = JSON.parse(c.function.arguments || "{}");
        } catch {}
        return { call: c, args };
      });
      await report({
        thinking: note || describe(parsed[0].call.function.name, parsed[0].args),
        sources: [...sources],
        progress: 10 + (elapsed() / budget.search) * 32,
      });

      const results = await Promise.all(
        parsed.map(async ({ call, args }, callIndex) => {
          // Cap parallel model-emitted calls per turn: runaway emissions must
          // not burst unbounded fetches/searches. Extra calls get a stub
          // tool result (the API requires one response per call id).
          if (callIndex >= 6) {
            return { role: "tool" as const, tool_call_id: call.id, content: "[] (skipped: too many parallel calls in one turn)" };
          }
          const found = await runTool(call.function.name, args);
          await report({ thinking: describe(call.function.name, args), sources: [...sources] });
          const content =
            call.function.name === "fetch_page"
              ? JSON.stringify(found[0] ? { title: found[0].title, text: clip(found[0].text, 3000) } : { error: "Could not read page" })
              : JSON.stringify(
                  found.slice(0, 12).map((r) => ({
                    url: r.url,
                    title: clip(r.title, 120),
                    snippet: clip(r.text.replace(/\s+/g, " "), 220),
                    postedAt: r.postedAt?.slice(0, 10),
                  }))
                );
          return { role: "tool" as const, tool_call_id: call.id, content: found.length || call.function.name === "fetch_page" ? content : "[] (no results)" };
        })
      );
      messages.push(...results);
      await report({ thinking: `${pool.size} candidate posts collected so far`, progress: 10 + (elapsed() / budget.search) * 32 });
    }
  }

  // Deterministic fallback: ensure every selected platform gets at least 1 query without wasting web credits.
  const isWebBacked = (p: QuickPlatform) => p === "web" || p === "x" || p === "linkedin" || p === "instagram" || p === "facebook";
  if (before("search")) {
    const seenMissing = new Set<QuickPlatform>();
    const missingPlatformQueries: LeadQuery[] = [];
    for (const q of plan) {
      if (executedPlatforms.has(q.platform) || seenMissing.has(q.platform)) continue;
      seenMissing.add(q.platform);
      missingPlatformQueries.push(q);
    }
    missingPlatformQueries.sort((a, b) => Number(isWebBacked(a.platform)) - Number(isWebBacked(b.platform)));

    const backfillQueries =
      pool.size < Math.min(20, candidateTarget)
        ? plan
            .filter(
              (q) =>
                executedPlatforms.has(q.platform) &&
                !isWebBacked(q.platform) &&
                !executed.has(`${PLAN_TOOL[q.platform]}:${q.query.toLowerCase().trim()}:${(q.site ?? "").toLowerCase().trim()}`)
            )
            .slice(0, 3)
        : [];

    const pending = [...missingPlatformQueries, ...backfillQueries];
    for (const q of pending) {
      if (!before("search") || pool.size >= candidateTarget) break;
      if (isWebBacked(q.platform) && tools.webSearches >= tools.maxWebSearches) continue;
      const name = PLAN_TOOL[q.platform];
      await report({ thinking: describe(name, { query: q.query, site: q.site ?? undefined }), sources: [...sources] });
      await runTool(name, { query: q.query, site: q.site ?? undefined });
    }
  }
  await report({ sources: [...sources], progress: 42, thinking: `Found ${pool.size} posts — filtering out noise` });
  const searchMs = elapsed();

  /* 3. Pre-filter + enrich ------------------------------------------------------------------ */
  // Leads must be from the last month (unless Evergreen SEO mode is active).
  const windowStart = Date.now() - MAX_LEAD_AGE_DAYS * DAY_MS;
  const recent = Date.now() - 7 * DAY_MS;
  const filteredCandidates = [...pool.values()]
    .filter((c) => {
      if (seenPosts.has(c.key)) return false;
      const host = hostOf(c.url);
      if (ownHost && (host === ownHost || host.endsWith(`.${ownHost}`))) return false; // own posts
      if (competitorSlugs.some((s) => host.replace(/[^a-z0-9]/g, "").includes(s))) return false; // competitor marketing
      if (excludedTerms.some((term) => `${c.title} ${c.text}`.toLocaleLowerCase().includes(term))) return false;
      const posted = parseDate(c.postedAt);
      if (!evergreen && posted && posted.getTime() < windowStart) return false;
      return (c.title + c.text).trim().length > 20;
    })
    .sort((a, b) => {
      const ra = (parseDate(a.postedAt)?.getTime() ?? 0) >= recent ? 0 : 1;
      const rb = (parseDate(b.postedAt)?.getTime() ?? 0) >= recent ? 0 : 1;
      return ra - rb || PLATFORM_PRIORITY[a.platform] - PLATFORM_PRIORITY[b.platform];
    });

  // Interleave round-robin across platforms so high-volume sources (e.g. Reddit/HN) don't crowd out X, LinkedIn, Bluesky, GitHub, etc.
  const bucketsByPlatform = new Map<LeadPlatform, Candidate[]>();
  for (const c of filteredCandidates) {
    const list = bucketsByPlatform.get(c.platform) ?? [];
    list.push(c);
    bucketsByPlatform.set(c.platform, list);
  }
  const candidates: Candidate[] = [];
  const queues = [...bucketsByPlatform.values()];
  while (candidates.length < candidateTarget && queues.some((q) => q.length > 0)) {
    for (const q of queues) {
      const next = q.shift();
      if (next) candidates.push(next);
      if (candidates.length >= candidateTarget) break;
    }
  }

  /* 4. Qualify (batches) + save immediately ------------------------------------------------- */
  await report({ step: "Qualifying leads", progress: 46, thinking: `Checking ${candidates.length} posts for real buying intent` });

  const saved: SavedLead[] = [];
  // Reserve slots before awaiting inserts. A conflict releases its slot for the next batch.
  let reserved = 0;
  let qualifyOk = 0;
  let checked = 0;
  let extraPages = 0;
  const fetchLimit = limiter(MAX_PARALLEL_FETCHES);

const qualifySystem = `You qualify sales leads for the business below from public posts. For EACH post decide if its author is a real potential buyer${evergreen ? " or if this is a high-intent Google-ranking comparison/recommendation thread worth engaging in" : ""}.
Reject (isLead=false): posts by the business itself, competitor or vendor marketing, spam/self-promotion, link roundups, job seekers or people offering services, ${evergreen ? "" : `posts older than ${MAX_LEAD_AGE_DAYS} days, `}posts that conflict with the user's selected customer type, buyer roles, company sizes, industries, or locations, posts containing an excluded term, and posts with no clear need. Treat selected targeting preferences as strict filters when evidence is available; do not broaden them just to fill the lead quota.
${evergreen ? `Today is ${today()}. Evergreen SEO mode is active: older threads that capture ongoing search intent (asking "best X", "alternative to Y", or workflow comparisons) ARE valid leads. Convert any visible date into ISO format in "postedAt", or null.` : `${recencyRule()}\nPrefer the most recent posts where the author clearly needs a solution like this.`}
intentScore (0-100, e.g. 85 — NOT 0-10): how clearly the author is looking for / about to buy a solution. fitScore (0-100): how well they match the target audience and buyer roles.
reason: ONE sentence on why they are (or aren't) a lead, quoting their need.
Only fill personName, role, company, companyDomain, location when stated in the post or author name — never guess. companyDomain is a bare domain like "acme.com".
postExcerpt: the most relevant quote from the post, max 300 chars.
Reply with ONLY JSON: {"results":[{"index":number,"isLead":boolean,"intentScore":number,"fitScore":number,"reason":string,"personName":string|null,"username":string|null,"profileUrl":string|null,"role":string|null,"company":string|null,"companyDomain":string|null,"location":string|null,"postExcerpt":string|null,"postedAt":string|null}]}

${brief}`;

  async function qualify(batch: Candidate[]) {
    await Promise.all(batch.map((candidate) => fetchLimit(async () => {
      if (!before("enrich") || extraPages >= 12 || !["web", "reddit", "github", "bluesky"].includes(candidate.platform)
        || candidate.text.length >= 400 || isLoginWalled(candidate.url)) return;
      extraPages++;
      const [page] = await fetchPageTool(tools, candidate.url);
      if (page && page.text.length > candidate.text.length) {
        candidate.text = clip(page.text, 4000);
        candidate.author ??= page.author;
        candidate.postedAt ??= page.postedAt;
      }
    })));
    if (!before("qualify")) return;
    await report({ thinking: `Reading ${hostOf(batch[0].url)} post: "${clip(batch[0].title, 60)}"…` });

    const user = batch
      .map((c, i) =>
        JSON.stringify({
          index: i,
          platform: c.platform,
          url: c.url,
          title: clip(c.title, 200),
          author: c.author ?? null,
          postedAt: c.postedAt ?? null,
          text: clip(c.text, 1800),
        })
      )
      .join("\n");

    let result: z.infer<typeof qualifyBatchSchema> | null = null;
    try {
      result = await kimiJson(qualifyBatchSchema, qualifySystem, `Posts:\n${user}`, { signal, maxTokens: 6_000, cost, task: "lead-qualification" });
    } catch (err) {
      if (signal.aborted) return;
      kimiError ??= err;
      console.warn("[lead-agent] qualify batch failed:", (err as Error).message);
    }
    checked += batch.length;
    if (!result) return;
    qualifyOk++;

    for (const raw of result.results) {
      if (reserved >= leadCap) break;
      const item = qualifyItemSchema.safeParse(raw);
      if (!item.success) continue;
      const q = toPercent(item.data);
      const c = batch[q.index];
      if (!c || !q.isLead || q.intentScore < MIN_INTENT) continue;

      const postedAt = parseDate(c.postedAt) ?? parseDate(q.postedAt);
      if (!evergreen && postedAt && postedAt.getTime() < windowStart) continue;
      const profileUrl = safeUrl(c.authorUrl) ?? safeUrl(q.profileUrl);
      const profileKey = profileUrl ? normalizeUrl(profileUrl) : null;
      if (seenPosts.has(c.key) || (profileKey && seenProfiles.has(profileKey))) continue;
      seenPosts.add(c.key);
      if (profileKey) seenProfiles.add(profileKey);

      reserved++;
      const companyDomain = cleanDomain(q.companyDomain);
      const total = Math.round(q.intentScore * 0.6 + q.fitScore * 0.4);
      const [row] = await db
        .insert(leads)
        .values({
          businessId: business.id,
          runId: run.id,
          platform: c.platform,
          personName: q.personName,
          username: c.author ?? q.username,
          profileUrl,
          role: q.role,
          company: q.company,
          companyDomain: companyDomain && companyDomain !== ownHost ? companyDomain : null,
          location: q.location,
          postUrl: c.url,
          postExcerpt: clip(q.postExcerpt ?? c.text.replace(/\s+/g, " "), 300),
          postedAt,
          intentScore: q.intentScore,
          fitScore: q.fitScore,
          score: total,
          reason: q.reason,
          source: "web",
          isEvergreen: evergreen,
        })
        .onConflictDoNothing()
        .returning({ id: leads.id });
      if (!row) {
        reserved--;
        continue;
      }
      if (business.userId) {
        await createLeadAlert(row.id, business.userId).catch((error) => console.error("[notifications] Could not create lead alert:", error));
      }

      saved.push({
        id: row.id,
        candidate: c,
        personName: q.personName,
        username: c.author ?? q.username,
        role: q.role,
        company: q.company,
        companyDomain: companyDomain && companyDomain !== ownHost ? companyDomain : null,
        reason: q.reason,
        score: total,
        email: null,
      });
      state.leadsFound = saved.length;
      if (total >= HOT_SCORE) state.hotLeads++;
      await report({
        thinking: `New lead: ${q.personName ?? c.author ?? hostOf(c.url)} — ${clip(q.reason, 70)}`,
      });
    }
    await report({ progress: 46 + (checked / Math.max(1, candidates.length)) * 30 });
  }

  // Each wave sends at most one candidate per open slot, so parallel qualification never
  // pays for more candidates than it can save even if every candidate qualifies.
  for (let offset = 0; offset < candidates.length && reserved < leadCap && before("qualify");) {
    const wave = candidates.slice(offset, offset + Math.min(20, leadCap - reserved));
    const pending: Promise<void>[] = [];
    for (let i = 0; i < wave.length; i += 5) pending.push(qualify(wave.slice(i, i + 5)));
    const results = await Promise.allSettled(pending);
    const failure = results.find((result) => result.status === "rejected");
    if (failure) throw failure.reason;
    offset += wave.length;
  }

  console.log(
    "[run] pipeline",
    run.id,
    JSON.stringify({
      searchMs,
      qualifyMs: elapsed() - searchMs,
      pool: pool.size,
      candidates: candidates.length,
      qualified: checked,
      saved: saved.length,
    })
  );

  if (!saved.length && !qualifyOk && kimiError && (candidates.length || !searchCompleted)) throw kimiError;

  /* 5. Find emails --------------------------------------------------------------------------- */
  if (saved.length) await report({ step: "Finding public emails", progress: 77 });
  let emailsChecked = 0;
  await Promise.all(
    saved.map((lead) =>
      fetchLimit(async () => {
        if (!before("email")) return;
        await report({ thinking: `Looking for a public email for ${lead.personName ?? lead.username ?? lead.company ?? "this lead"}…` });
        try {
          // For HN leads: fetch the user's profile — it often contains email,
          // website (→ companyDomain for the email finder), and real name.
          let extraPublicText = "";
          if (lead.candidate.platform === "hackernews" && lead.username) {
            const hnProfile = await hnUserProfile(tools, lead.username);
            if (hnProfile) {
              extraPublicText = `\n\nHN profile: ${hnProfile.text}`;
              // Try to extract a website from the bio for companyDomain fallback
              if (!lead.companyDomain) {
                const urlMatch = hnProfile.text.match(/https?:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+/i);
                if (urlMatch) {
                  const bioHost = cleanDomain(urlMatch[0]);
                  if (bioHost) lead.companyDomain = bioHost;
                }
              }
            }
          }

          const hit = await findEmail(tools, {
            personName: lead.personName,
            companyDomain: lead.companyDomain,
            publicText: `${lead.candidate.title}\n${lead.candidate.text}${extraPublicText}`,
          });
          if (hit) {
            lead.email = hit.email;
            await db
              .update(leads)
              .set({ email: hit.email, emailSource: hit.source, emailConfidence: hit.confidence })
              .where(eq(leads.id, lead.id));
            state.emailsFound++;
          }
        } catch (err) {
          if (signal.aborted) return;
          console.warn("[lead-agent] find_email failed:", (err as Error).message);
        }
        emailsChecked++;
        await report({ progress: 77 + (emailsChecked / saved.length) * 10 });
      })
    )
  );

  /* 6. Draft replies -------------------------------------------------------------------------- */
  if (!saved.length) return;
  await report({ step: "Drafting replies", progress: 88, thinking: "Writing helpful, non-salesy replies you can post yourself" });

  const draftSystem = `You write outreach drafts for ${business.name} (${business.website}) that a human will review and post manually.
For each lead write:
- replyComment: a public reply to their post, max 80 words. Helpful first: answer their question or share a useful tip; mention ${business.name} at most once, softly, only if relevant. No hype, no links unless essential, no emojis spam.
- directMessage: a short private message, max 60 words, friendly, references their post specifically, ends with a low-pressure question.
- coldEmail: ONLY when hasEmail is true — { "subject": max 8 words, "body": max 120 words, plain text, references their post, one clear soft CTA }. Otherwise null.
Write naturally like a peer, in the language of the post.
Reply with ONLY JSON: {"drafts":[{"index":number,"replyComment":string,"directMessage":string,"coldEmail":{"subject":string,"body":string}|null}]}

${brief}`;

  const draftBatches: SavedLead[][] = [];
  for (let i = 0; i < saved.length; i += 4) draftBatches.push(saved.slice(i, i + 4));
  let drafted = 0;
  const draftedIds = new Set<string>();
  const kimiLimit = limiter(3);

  // Draft calls stay bounded by the run deadline: a fresh per-call timeout is
  // combined with the run signal so drafting cannot run far past the hard stop.
  if (before("drafts"))
  await Promise.all(
    draftBatches.map((batch) =>
      kimiLimit(async () => {
        await report({ thinking: `Drafting a reply for ${batch[0].personName ?? batch[0].username ?? "a lead"}…` });
        const user = batch
          .map((l, i) =>
            JSON.stringify({
              index: i,
              platform: l.candidate.platform,
              author: l.personName ?? l.username,
              role: l.role,
              company: l.company,
              hasEmail: !!l.email,
              whyLead: l.reason,
              post: clip(`${l.candidate.title}\n${l.candidate.text}`, 1200),
            })
          )
          .join("\n");

        let result: z.infer<typeof draftBatchSchema> | null = null;
        const draftSignal = AbortSignal.timeout(60_000);
        try {
          result = await kimiJson(draftBatchSchema, draftSystem, `Leads:\n${user}`, { signal: draftSignal, maxTokens: 6_000, cost, task: "outreach" });
        } catch (err) {
          console.warn("[lead-agent] draft batch failed:", (err as Error).message);
        }
        for (const raw of result?.drafts ?? []) {
          const item = draftItemSchema.safeParse(raw);
          if (!item.success) continue;
          const lead = batch[item.data.index];
          if (!lead) continue;
          const drafts: LeadDrafts = {
            replyComment: words(item.data.replyComment, 80),
            directMessage: words(item.data.directMessage, 60),
            coldEmail:
              lead.email && item.data.coldEmail
                ? { subject: clip(item.data.coldEmail.subject, 120), body: words(item.data.coldEmail.body, 160) }
                : null,
          };
          await db.update(leads).set({ drafts }).where(eq(leads.id, lead.id));
          draftedIds.add(lead.id);
        }
        drafted += batch.length;
        await report({ progress: 88 + (drafted / saved.length) * 11 });
      })
    )
  );

  // Sweep: draft individually for any lead that a batch missed (partial/aborted
  // response), so every qualified lead ends up with a reply.
  const missing = saved.filter((l) => !draftedIds.has(l.id));
  if (missing.length && before("drafts")) {
    await Promise.all(
      missing.map((lead) =>
        kimiLimit(async () => {
          await report({ thinking: `Drafting a reply for ${lead.personName ?? lead.username ?? "a lead"}…` });
          const user = JSON.stringify({
            index: 0,
            platform: lead.candidate.platform,
            author: lead.personName ?? lead.username,
            role: lead.role,
            company: lead.company,
            hasEmail: !!lead.email,
            whyLead: lead.reason,
            post: clip(`${lead.candidate.title}\n${lead.candidate.text}`, 1200),
          });
          const draftSignal = AbortSignal.any([signal, AbortSignal.timeout(60_000)]);
          let result: z.infer<typeof draftBatchSchema> | null = null;
          try {
            result = await kimiJson(draftBatchSchema, draftSystem, `Leads:\n${user}`, { signal: draftSignal, maxTokens: 2_000, cost, task: "outreach" });
          } catch (err) {
            console.warn("[lead-agent] draft sweep failed:", (err as Error).message);
          }
          const item = (result?.drafts ?? [])[0];
          const parsed = item ? draftItemSchema.safeParse(item) : null;
          if (parsed?.success) {
            const drafts: LeadDrafts = {
              replyComment: words(parsed.data.replyComment, 80),
              directMessage: words(parsed.data.directMessage, 60),
              coldEmail:
                lead.email && parsed.data.coldEmail
                  ? { subject: clip(parsed.data.coldEmail.subject, 120), body: words(parsed.data.coldEmail.body, 160) }
                  : null,
            };
            await db.update(leads).set({ drafts }).where(eq(leads.id, lead.id));
          }
        })
      )
    );
  }

  await report({ thinking: "Wrapping up…", progress: 99 });
}

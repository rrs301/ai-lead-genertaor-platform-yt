import "server-only";
import { desc, eq, gte, sql } from "drizzle-orm";
import { db, runCostRecords, users } from "@/db";
import type { RunCost } from "@/lib/ai/tools/shared";
import { PLAN_CATALOG, type Plan } from "@/lib/plans-config";
import { formatMicrosUsd } from "@/lib/billing/format";

export { formatMicrosUsd };

/**
 * Server-side execution budgets to prevent any single account from generating unbounded infra spend.
 */
export const EXECUTION_BUDGETS = {
  quick: {
    maxAiCalls: 28,
    maxInputTokens: 220_000,
    maxOutputTokens: 45_000,
    maxTavilyCredits: 16,
    maxHunterCredits: 15,
    // You.com Web Search API calls ($5/1k) and router web_extract URLs ($0.90/1k).
    maxYouSearchCredits: 20,
    maxYouExtractCredits: 10,
    maxRetries: 3,
    maxBrowserSteps: 0,
    maxDurationMs: 245_000,
  },
  deep: {
    maxAiCalls: 70,
    maxInputTokens: 550_000,
    maxOutputTokens: 90_000,
    maxTavilyCredits: 18,
    maxHunterCredits: 25,
    maxYouSearchCredits: 24,
    maxYouExtractCredits: 15,
    maxRetries: 4,
    maxBrowserSteps: 40,
    maxDurationMs: 290_000,
  },
} as const;

/**
 * Configurable unit cost assumptions (USD micro-dollars, 1 USD = 1,000,000 micros).
 * Calibrated against measured baseline (~$0.34 per standard search).
 */
function envMicros(name: string, defaultMicros: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : defaultMicros;
}

type ModelPricing = { inputMicrosPer1K: number; outputMicrosPer1K: number };

/**
 * Optional per-model token pricing from AI_MODEL_PRICING (JSON map of
 * model -> {inputMicrosPer1K, outputMicrosPer1K}). No prices are guessed: a model
 * without an entry is costed at the existing global env-configured rates, so unset
 * config = exactly the previous behavior. Rates come from the provider's published
 * price sheet (You.com: https://you.com/pricing) or provider-reported cost.
 */
function modelPricingTable(): Record<string, ModelPricing> {
  const raw = process.env.AI_MODEL_PRICING;
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, ModelPricing> = {};
    for (const [model, value] of Object.entries(parsed)) {
      const p = value as { inputMicrosPer1K?: unknown; outputMicrosPer1K?: unknown };
      const input = Number(p?.inputMicrosPer1K);
      const output = Number(p?.outputMicrosPer1K);
      if (model && Number.isFinite(input) && input >= 0 && Number.isFinite(output) && output >= 0) {
        out[model] = { inputMicrosPer1K: Math.round(input), outputMicrosPer1K: Math.round(output) };
      }
    }
    return out;
  } catch (err) {
    console.warn("[cost] AI_MODEL_PRICING is not valid JSON — using global rates:", (err as Error).message);
    return {};
  }
}

export function estimateRunCostMicros(cost: {
  inputTokens: number;
  outputTokens: number;
  tavilyCredits: number;
  hunterCredits: number;
  browserDurationMs: number;
  /** You.com Web Search API calls (router built-in searches + search provider). */
  youSearchCredits?: number;
  /** URLs fetched by the router's built-in web_extract. */
  youExtractCredits?: number;
  /** Per-model token attribution; priced models use AI_MODEL_PRICING, the rest global rates. */
  usageByModel?: Record<string, { input: number; output: number }>;
}): number {
  // Default: ~$1.00 / 1M input tokens (1 micro/token), ~$3.00 / 1M output tokens (3 micros/token),
  // ~$0.008 / Tavily credit (8000 micros), ~$0.03 / Hunter credit (30000 micros), ~$0.0005/s computer (~500 micros/s)
  const inPer1M = envMicros("COST_INPUT_MICROS_PER_1K", 1_000); // 1,000 micros per 1K = $1/1M
  const outPer1M = envMicros("COST_OUTPUT_MICROS_PER_1K", 3_000); // 3,000 micros per 1K = $3/1M
  const tavilyUnit = envMicros("COST_TAVILY_CREDIT_MICROS", 8_000);
  const hunterUnit = envMicros("COST_HUNTER_CREDIT_MICROS", 30_000);
  const browserSecUnit = envMicros("COST_BROWSER_SEC_MICROS", 500);
  // Published You.com rates: Web Search $5/1k calls, Extract $0.90/1k URLs (you.com/pricing).
  const youSearchUnit = envMicros("COST_YOU_SEARCH_CREDIT_MICROS", 5_000);
  const youExtractUnit = envMicros("COST_YOU_EXTRACT_CREDIT_MICROS", 900);

  // Token cost: per-model rates where configured, everything else at the global rates.
  const pricing = modelPricingTable();
  let tokenMicros = 0;
  let unpricedIn = cost.inputTokens;
  let unpricedOut = cost.outputTokens;
  for (const [model, usage] of Object.entries(cost.usageByModel ?? {})) {
    const rates = pricing[model];
    if (!rates) continue;
    tokenMicros +=
      Math.round((usage.input / 1_000) * rates.inputMicrosPer1K) + Math.round((usage.output / 1_000) * rates.outputMicrosPer1K);
    unpricedIn = Math.max(0, unpricedIn - usage.input);
    unpricedOut = Math.max(0, unpricedOut - usage.output);
  }
  tokenMicros += Math.round((unpricedIn / 1_000) * inPer1M) + Math.round((unpricedOut / 1_000) * outPer1M);

  const apiMicros =
    cost.tavilyCredits * tavilyUnit +
    cost.hunterCredits * hunterUnit +
    (cost.youSearchCredits ?? 0) * youSearchUnit +
    (cost.youExtractCredits ?? 0) * youExtractUnit;
  const browserMicros = Math.round((cost.browserDurationMs / 1_000) * browserSecUnit);
  return Math.max(0, tokenMicros + apiMicros + browserMicros);
}

export async function persistRunCostRecord(params: {
  runId: string;
  userId: number | null;
  businessId: string;
  searchMode: "quick" | "deep";
  planSlug: string;
  creditsReserved: number;
  creditsConsumed: number;
  cost: RunCost;
  executionDurationMs: number;
  leadsDiscovered: number;
  qualifiedLeads: number;
  runStatus: "succeeded" | "failed";
  failureReason?: string | null;
}) {
  const estimatedCostMicros = estimateRunCostMicros({
    inputTokens: params.cost.kimiTokensIn,
    outputTokens: params.cost.kimiTokensOut,
    tavilyCredits: params.cost.tavilyCredits,
    hunterCredits: params.cost.hunterCredits,
    browserDurationMs: params.cost.browserDurationMs,
  });

  await db
    .insert(runCostRecords)
    .values({
      runId: params.runId,
      userId: params.userId,
      businessId: params.businessId,
      searchMode: params.searchMode,
      planSlug: params.planSlug,
      creditsReserved: params.creditsReserved,
      creditsConsumed: params.creditsConsumed,
      aiModelNames: params.cost.modelsUsed,
      aiCalls: params.cost.kimiCalls,
      inputTokens: params.cost.kimiTokensIn,
      outputTokens: params.cost.kimiTokensOut,
      tavilyCredits: params.cost.tavilyCredits,
      hunterCredits: params.cost.hunterCredits,
      browserSteps: params.cost.browserSteps,
      browserDurationMs: params.cost.browserDurationMs,
      retryCount: params.cost.retryCount,
      executionDurationMs: Math.max(0, Math.round(params.executionDurationMs)),
      estimatedCostMicros,
      leadsDiscovered: params.leadsDiscovered,
      qualifiedLeads: params.qualifiedLeads,
      runStatus: params.runStatus,
      failureReason: params.failureReason ?? null,
    })
    .onConflictDoUpdate({
      target: runCostRecords.runId,
      set: {
        creditsConsumed: params.creditsConsumed,
        aiModelNames: params.cost.modelsUsed,
        aiCalls: params.cost.kimiCalls,
        inputTokens: params.cost.kimiTokensIn,
        outputTokens: params.cost.kimiTokensOut,
        tavilyCredits: params.cost.tavilyCredits,
        hunterCredits: params.cost.hunterCredits,
        browserSteps: params.cost.browserSteps,
        browserDurationMs: params.cost.browserDurationMs,
        retryCount: params.cost.retryCount,
        executionDurationMs: Math.max(0, Math.round(params.executionDurationMs)),
        estimatedCostMicros,
        leadsDiscovered: params.leadsDiscovered,
        qualifiedLeads: params.qualifiedLeads,
        runStatus: params.runStatus,
        failureReason: params.failureReason ?? null,
      },
    });
}

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
  return sorted[idx];
}

export async function getAdminCostAnalytics(days = 30) {
  const since = new Date(Date.now() - days * 86_400_000);
  const rows = await db
    .select({
      record: runCostRecords,
      userEmail: users.email,
      userPlan: users.plan,
    })
    .from(runCostRecords)
    .leftJoin(users, eq(users.id, runCostRecords.userId))
    .where(gte(runCostRecords.createdAt, since))
    .orderBy(desc(runCostRecords.createdAt))
    .limit(2000);

  const allCosts = rows.map((r) => r.record.estimatedCostMicros).sort((a, b) => a - b);
  const quickCosts = rows
    .filter((r) => r.record.searchMode === "quick")
    .map((r) => r.record.estimatedCostMicros)
    .sort((a, b) => a - b);
  const deepCosts = rows
    .filter((r) => r.record.searchMode === "deep")
    .map((r) => r.record.estimatedCostMicros)
    .sort((a, b) => a - b);

  const totalSpendMicros = allCosts.reduce((sum, c) => sum + c, 0);
  const totalQualifiedLeads = rows.reduce((sum, r) => sum + r.record.qualifiedLeads, 0);
  const totalCreditsConsumed = rows.reduce((sum, r) => sum + r.record.creditsConsumed, 0);

  const avgCostMicros = allCosts.length ? Math.round(totalSpendMicros / allCosts.length) : 0;
  const avgStandardCostMicros = quickCosts.length
    ? Math.round(quickCosts.reduce((s, c) => s + c, 0) / quickCosts.length)
    : 0;
  const avgDeepCostMicros = deepCosts.length
    ? Math.round(deepCosts.reduce((s, c) => s + c, 0) / deepCosts.length)
    : 0;

  const byTierMap = new Map<
    string,
    { tier: string; runs: number; totalCostMicros: number; creditsConsumed: number; leads: number }
  >();
  const byCustomerMap = new Map<
    number,
    {
      userId: number;
      email: string;
      plan: string;
      runs: number;
      totalCostMicros: number;
      creditsConsumed: number;
      leads: number;
    }
  >();

  for (const r of rows) {
    const tier = r.record.planSlug || "free";
    const tEntry = byTierMap.get(tier) ?? {
      tier,
      runs: 0,
      totalCostMicros: 0,
      creditsConsumed: 0,
      leads: 0,
    };
    tEntry.runs += 1;
    tEntry.totalCostMicros += r.record.estimatedCostMicros;
    tEntry.creditsConsumed += r.record.creditsConsumed;
    tEntry.leads += r.record.qualifiedLeads;
    byTierMap.set(tier, tEntry);

    if (r.record.userId) {
      const cEntry = byCustomerMap.get(r.record.userId) ?? {
        userId: r.record.userId,
        email: r.userEmail ?? `user#${r.record.userId}`,
        plan: r.userPlan ?? tier,
        runs: 0,
        totalCostMicros: 0,
        creditsConsumed: 0,
        leads: 0,
      };
      cEntry.runs += 1;
      cEntry.totalCostMicros += r.record.estimatedCostMicros;
      cEntry.creditsConsumed += r.record.creditsConsumed;
      cEntry.leads += r.record.qualifiedLeads;
      byCustomerMap.set(r.record.userId, cEntry);
    }
  }

  // Gross margin estimate across active tiers
  const tierUsers = await db
    .select({ plan: users.plan, n: sql<number>`count(*)::int` })
    .from(users)
    .groupBy(users.plan);

  let estimatedMonthlyRevenueCents = 0;
  let totalAllocatedMonthlyCredits = 0;
  for (const row of tierUsers) {
    const def = PLAN_CATALOG[row.plan as Plan] ?? PLAN_CATALOG.free;
    estimatedMonthlyRevenueCents += row.n * def.monthlyPriceCents;
    totalAllocatedMonthlyCredits += row.n * def.monthlyCredits;
  }

  const estimatedMonthlyRevenueMicros = estimatedMonthlyRevenueCents * 10_000;
  const grossMarginPercent =
    estimatedMonthlyRevenueMicros > 0
      ? Math.round(((estimatedMonthlyRevenueMicros - totalSpendMicros) / estimatedMonthlyRevenueMicros) * 1000) / 10
      : null;

  const expensiveAccounts = [...byCustomerMap.values()]
    .sort((a, b) => b.totalCostMicros - a.totalCostMicros)
    .slice(0, 15);

  return {
    windowDays: days,
    totalRuns: rows.length,
    avgStandardCostMicros,
    avgDeepCostMicros,
    avgCostMicros,
    medianCostMicros: percentile(allCosts, 0.5),
    p90CostMicros: percentile(allCosts, 0.9),
    costPerQualifiedLeadMicros: totalQualifiedLeads > 0 ? Math.round(totalSpendMicros / totalQualifiedLeads) : 0,
    totalSpendMicros,
    totalCreditsConsumed,
    totalAllocatedMonthlyCredits,
    creditUtilizationPercent:
      totalAllocatedMonthlyCredits > 0
        ? Math.min(100, Math.round((totalCreditsConsumed / totalAllocatedMonthlyCredits) * 1000) / 10)
        : 0,
    estimatedMonthlyRevenueCents,
    grossMarginPercent,
    byMode: {
      quick: { runs: quickCosts.length, totalCostMicros: quickCosts.reduce((s, c) => s + c, 0), avgCostMicros: avgStandardCostMicros },
      deep: { runs: deepCosts.length, totalCostMicros: deepCosts.reduce((s, c) => s + c, 0), avgCostMicros: avgDeepCostMicros },
    },
    byTier: [...byTierMap.values()],
    expensiveAccounts,
    recentRuns: rows.slice(0, 40).map((r) => ({
      ...r.record,
      userEmail: r.userEmail,
    })),
  };
}

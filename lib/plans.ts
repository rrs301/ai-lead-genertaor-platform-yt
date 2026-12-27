import "server-only";
import { and, asc, eq, gt, inArray, sql, type SQL } from "drizzle-orm";
import { db, leadRuns, topupPurchases, type User } from "@/db";
import {
  getCreditSummary,
  lockUserBilling,
  settleRunReservation,
  syncCreditBalanceInTx,
  type CreditSummary,
} from "@/lib/credits";
import {
  resolveUserEntitlements,
  type PlanTransaction,
  type UserEntitlements,
} from "@/lib/entitlements";
import {
  CREDIT_COSTS,
  DEEP_SEARCH_COMING_SOON_MESSAGE,
  DEEP_SEARCH_ENABLED,
  getCreditCost,
  PLAN_CATALOG,
  TOPUP_PACKS,
  type BillingInterval,
  type Plan,
  type PlanFeatures,
  type SubscriptionState,
} from "@/lib/plans-config";

export {
  CREDIT_COSTS,
  DEEP_SEARCH_COMING_SOON_MESSAGE,
  DEEP_SEARCH_ENABLED,
  getCreditCost,
  PLAN_CATALOG as PLANS,
  type BillingInterval,
  type Plan,
  type PlanFeatures,
  type SubscriptionState,
};
export type { PlanTransaction };

export type Usage = {
  plan: Plan;
  rawPlan: Plan;
  planName: string;
  subscriptionState: SubscriptionState;
  billingInterval: BillingInterval | null;
  paidFeaturesRestricted: boolean;
  suspended: boolean;
  creditsRemaining: number;
  monthlyLimit: number;
  monthlyRemaining: number;
  monthlyUsed: number;
  trialGranted: number;
  trialRemaining: number;
  trialExpiresAt: string | null;
  purchasedRemaining: number;
  reservedCredits: number;
  resetsAt: string;
  leadsPerRunLimit: number;
  businessesLimit: number;
  seatsLimit: number;
  activeSchedulesLimit: number;
  allowedScheduleFrequencies: readonly ("daily" | "weekdays" | "weekly")[];
  connectedAppsLimit: number | null;
  features: PlanFeatures;
  activeTopups: CreditSummary["activeTopups"];
  // Legacy aliases kept for backwards-compatible UI components while transitioning
  runsUsed: number;
  runsLimit: number;
  runsRemaining: number;
};

export const getPlan = (user: Pick<User, "plan">): Plan => user.plan;
export const leadCapFor = (plan: Plan) => PLAN_CATALOG[plan].maxLeadsPerSearch;
export const connectedAppLimitFor = (plan: Plan) => PLAN_CATALOG[plan].connectedAppsLimit;
export const canUseSchedules = (plan: Plan) => PLAN_CATALOG[plan].maxActiveSchedules > 0;
export const freeCapNotice = (cap: number, plan: Plan = "free") =>
  plan === "free"
    ? `Free plan shows up to ${cap} leads per search. Upgrade to Starter or Growth for more leads.`
    : `${PLAN_CATALOG[plan].name} plan saved up to ${cap} leads for this search.`;

export async function lockLeadQuota(tx: PlanTransaction, userId: number) {
  await lockUserBilling(tx, userId);
}

const STALE_LEAD_RUN_MS = 7 * 60_000;

/**
 * Expires stale queued/running lead runs and refunds their reserved credits if eligible.
 */
export async function expireStaleLeadRuns(
  scope: SQL,
  connection: typeof db | PlanTransaction = db,
  now = new Date()
) {
  const stale = await connection
    .update(leadRuns)
    .set({
      status: "failed",
      error: "The run stopped unexpectedly (timed out). Please try again.",
      thinking: null,
      finishedAt: now,
    })
    .where(
      and(
        scope,
        inArray(leadRuns.status, ["queued", "running"]),
        sql`coalesce(${leadRuns.startedAt}, ${leadRuns.createdAt}) < ${new Date(now.getTime() - STALE_LEAD_RUN_MS).toISOString()}::timestamp`
      )
    )
    .returning({
      id: leadRuns.id,
      mode: leadRuns.mode,
      leadsFound: leadRuns.leadsFound,
      stopRequested: leadRuns.stopRequested,
    });

  for (const run of stale) {
    try {
      await settleRunReservation(
        run.id,
        {
          status: "failed",
          mode: run.mode,
          leadsFound: run.leadsFound,
          stopRequested: run.stopRequested,
          failureReason: "Run timed out before finishing.",
        },
        connection === db ? undefined : (connection as PlanTransaction)
      );
    } catch (error) {
      console.error("[credits] Failed to settle stale run reservation", run.id, error);
    }
  }
}

function buildUsage(ent: UserEntitlements, credits: CreditSummary): Usage {
  const planDef = PLAN_CATALOG[ent.effectivePlan];
  return {
    plan: ent.effectivePlan,
    rawPlan: ent.rawPlan,
    planName: planDef.name,
    subscriptionState: ent.subscriptionState,
    billingInterval: ent.billingInterval,
    paidFeaturesRestricted: ent.paidFeaturesRestricted,
    suspended: ent.suspended,
    creditsRemaining: credits.totalAvailable,
    monthlyLimit: credits.monthlyLimit,
    monthlyRemaining: credits.monthlyRemaining,
    monthlyUsed: credits.monthlyUsed,
    trialGranted: credits.trialGranted,
    trialRemaining: credits.trialRemaining,
    trialExpiresAt: credits.trialExpiresAt,
    purchasedRemaining: credits.purchasedRemaining,
    reservedCredits: credits.reservedCredits,
    resetsAt: credits.monthlyPeriodEnd,
    leadsPerRunLimit: ent.limits.maxLeadsPerSearch,
    businessesLimit: ent.limits.maxBusinesses,
    seatsLimit: ent.limits.maxSeats,
    activeSchedulesLimit: ent.limits.maxActiveSchedules,
    allowedScheduleFrequencies: ent.limits.allowedScheduleFrequencies,
    connectedAppsLimit: ent.limits.connectedAppsLimit,
    features: ent.limits.features,
    activeTopups: credits.activeTopups,
    runsUsed: credits.monthlyUsed,
    runsLimit: credits.monthlyLimit,
    runsRemaining: credits.totalAvailable,
  };
}

export async function getUsage(
  userId: number,
  connection: typeof db | PlanTransaction = db,
  now = new Date()
): Promise<Usage> {
  await expireStaleLeadRuns(eq(leadRuns.userId, userId), connection, now);
  if (connection === db) {
    const [ent, credits] = await Promise.all([
      resolveUserEntitlements(userId, db, now),
      getCreditSummary(userId, now),
    ]);
    return buildUsage(ent, credits);
  }
  const tx = connection as PlanTransaction;
  const { balance, entitlements } = await syncCreditBalanceInTx(tx, userId, now);
  const activeTopups = await tx
    .select({
      id: topupPurchases.id,
      creditsGranted: topupPurchases.creditsGranted,
      creditsRemaining: topupPurchases.creditsRemaining,
      purchasedAt: topupPurchases.purchasedAt,
      expiresAt: topupPurchases.expiresAt,
    })
    .from(topupPurchases)
    .where(
      and(
        eq(topupPurchases.userId, userId),
        eq(topupPurchases.status, "active"),
        gt(topupPurchases.creditsRemaining, 0),
        gt(topupPurchases.expiresAt, now)
      )
    )
    .orderBy(asc(topupPurchases.expiresAt));

  const credits: CreditSummary = {
    monthlyLimit: balance.monthlyCreditsLimit,
    monthlyRemaining: balance.monthlyCreditsRemaining,
    monthlyUsed: Math.max(0, balance.monthlyCreditsLimit - balance.monthlyCreditsRemaining),
    monthlyPeriodStart: balance.monthlyPeriodStart.toISOString(),
    monthlyPeriodEnd: balance.monthlyPeriodEnd.toISOString(),
    trialGranted: entitlements.trial?.status === "active" ? entitlements.trial.creditsGranted : 0,
    trialRemaining: balance.trialCreditsRemaining,
    trialExpiresAt:
      entitlements.trial?.status === "active" ? entitlements.trial.expiresAt.toISOString() : null,
    purchasedRemaining: balance.purchasedCreditsRemaining,
    reservedCredits: balance.reservedCredits,
    totalAvailable:
      Math.max(0, balance.monthlyCreditsRemaining) +
      Math.max(0, balance.trialCreditsRemaining) +
      Math.max(0, balance.purchasedCreditsRemaining),
    activeTopups: activeTopups.map((t) => ({
      id: t.id,
      creditsGranted: t.creditsGranted,
      creditsRemaining: t.creditsRemaining,
      purchasedAt: t.purchasedAt.toISOString(),
      expiresAt: t.expiresAt.toISOString(),
    })),
  };
  return buildUsage(entitlements, credits);
}

export async function canStartRun(
  userId: number,
  connection?: PlanTransaction,
  now?: Date,
  mode: "quick" | "deep" = "quick"
) {
  const usage = await getUsage(userId, connection ?? db, now);
  const cost = getCreditCost(mode);
  const modeAllowed = mode === "quick" || (DEEP_SEARCH_ENABLED && usage.features.deepSearch);
  return {
    allowed: !usage.suspended && modeAllowed && usage.creditsRemaining >= cost,
    usage,
    cost,
  };
}

/** Short countdown to the next credit reset, e.g. "12d" or "7h 53m". */
export function resetCountdown(resetsAt: string, now = Date.now()) {
  const diffMs = Math.max(0, Date.parse(resetsAt) - now);
  const hours = Math.floor(diffMs / 3_600_000);
  if (hours >= 48) {
    const days = Math.floor(hours / 24);
    return `${days}d`;
  }
  const minutes = Math.max(1, Math.ceil(diffMs / 60_000));
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;
}

export function quotaMessage(usage: Usage, mode: "quick" | "deep" = "quick") {
  if (usage.suspended) {
    return "Your account is currently suspended. Contact support for assistance.";
  }
  if (mode === "deep" && !DEEP_SEARCH_ENABLED) {
    return DEEP_SEARCH_COMING_SOON_MESSAGE;
  }
  if (usage.paidFeaturesRestricted && mode === "deep") {
    return "Your subscription payment is past due. Update your payment method in Billing to restore Deep search.";
  }
  const cost = getCreditCost(mode);
  if (mode === "deep" && !usage.features.deepSearch) {
    return "Deep search uses 3 credits and requires Starter, Growth, or Agency. Upgrade your plan to unlock Deep search.";
  }
  if (usage.creditsRemaining < cost) {
    if (usage.creditsRemaining === 0) {
      return "You've used all your monthly search credits. Upgrade your plan or purchase additional credits to continue.";
    }
    const smallestPack = TOPUP_PACKS[0];
    const largestPack = TOPUP_PACKS[TOPUP_PACKS.length - 1];
    return `This ${mode} search requires ${cost} search credits, and you have ${usage.creditsRemaining} left. Upgrade your plan or purchase a credit pack — from ${smallestPack.credits} for ${smallestPack.priceLabel} up to ${largestPack.credits} for ${largestPack.priceLabel}.`;
  }
  return `You have ${usage.creditsRemaining} search credits available.`;
}

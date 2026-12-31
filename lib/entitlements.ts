import "server-only";
import { and, count, eq, ne } from "drizzle-orm";
import {
  businesses,
  db,
  leadSchedules,
  subscriptionEntitlementHistory,
  subscriptions,
  trials,
  userIntegrations,
  users,
  type User,
} from "@/db";
import type { IntegrationProvider } from "@/lib/integrations/providers";
import {
  DUNNING_POLICY,
  PLAN_CATALOG,
  type BillingInterval,
  type Plan,
  type PlanFeatures,
  type SubscriptionState,
} from "@/lib/plans-config";

export type PlanTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type DbOrTx = typeof db | PlanTransaction;

export type EntitlementErrorCode =
  | "SUSPENDED"
  | "INSUFFICIENT_CREDITS"
  | "PLAN_UPGRADE_REQUIRED"
  | "PAYMENT_PAST_DUE_RESTRICTED"
  | "LIMIT_REACHED";

export class EntitlementError extends Error {
  readonly code: EntitlementErrorCode;
  readonly status: number;
  readonly requiredPlan?: Plan;

  constructor(
    message: string,
    code: EntitlementErrorCode,
    status = 403,
    requiredPlan?: Plan
  ) {
    super(message);
    this.code = code;
    this.status = status;
    this.requiredPlan = requiredPlan;
  }
}

export type EffectiveLimits = {
  monthlyCredits: number;
  maxLeadsPerSearch: number;
  maxBusinesses: number;
  maxSeats: number;
  maxActiveSchedules: number;
  allowedScheduleFrequencies: readonly ("daily" | "weekdays" | "weekly")[];
  connectedAppsLimit: number | null;
  searchModes: readonly ("quick" | "deep")[];
  features: PlanFeatures;
};

export type UserEntitlements = {
  userId: number;
  email: string;
  name: string | null;
  role: "user" | "admin";
  effectivePlan: Plan;
  rawPlan: Plan;
  subscriptionState: SubscriptionState;
  billingInterval: BillingInterval | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  pastDueSince: Date | null;
  gracePeriodEndsAt: Date | null;
  paidFeaturesRestricted: boolean;
  suspended: boolean;
  suspendedReason: string | null;
  bachsCustomerId: string | null;
  bachsSubscriptionId: string | null;
  bachsProductId: string | null;
  bachsSubscriptionStatus: string | null;
  trial: {
    id: string;
    status: string;
    startedAt: Date;
    expiresAt: Date;
    creditsGranted: number;
    creditsRemaining: number;
  } | null;
  legacyProEntitlement: User["legacyProEntitlement"];
  limits: EffectiveLimits;
};

export function parseAdminEmails(): Set<string> {
  const raw = process.env.ADMIN_EMAILS ?? "";
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function isAdminUser(
  user: Pick<User, "role" | "email"> & { suspendedAt?: User["suspendedAt"]; subscriptionState?: User["subscriptionState"] }
): boolean {
  if (user.suspendedAt != null || user.subscriptionState === "suspended") return false;
  if (user.role === "admin") return true;
  return parseAdminEmails().has(user.email.toLowerCase());
}

/**
 * Computes effective entitlements for a user from verified DB state.
 * Lazily expires ended trials or lapsed period-end cancellations safely when called inside a transaction or top-level read.
 */
export async function resolveUserEntitlements(
  userId: number,
  connection: DbOrTx = db,
  now = new Date()
): Promise<UserEntitlements> {
  const [user] = await connection.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new Error("Account not found.");

  const [trialRow] = await connection
    .select()
    .from(trials)
    .where(eq(trials.userId, userId))
    .limit(1);

  const [subRow] = user.bachsSubscriptionId
    ? await connection
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.bachsSubscriptionId, user.bachsSubscriptionId))
        .limit(1)
    : [];

  let rawPlan: Plan = user.plan;
  let state: SubscriptionState = user.subscriptionState;
  const suspended = user.suspendedAt !== null || state === "suspended";

  // 1. Check active trial expiration
  let activeTrial = trialRow ?? null;
  if (activeTrial && activeTrial.status === "active" && activeTrial.expiresAt.getTime() <= now.getTime()) {
    await connection
      .update(trials)
      .set({ status: "expired", endedAt: now })
      .where(and(eq(trials.id, activeTrial.id), eq(trials.status, "active")));
    activeTrial = { ...activeTrial, status: "expired", endedAt: now };

    if (!user.bachsSubscriptionId && (user.subscriptionState === "trialing" || user.plan === "growth")) {
      await connection
        .update(users)
        .set({ plan: "free", subscriptionState: "free", planUpdatedAt: now })
        .where(eq(users.id, userId));
      await pauseSchedulesAboveLimit(userId, 0, connection);
      await connection.insert(subscriptionEntitlementHistory).values({
        userId,
        previousPlan: rawPlan,
        newPlan: "free",
        previousState: state,
        newState: "free",
        source: "trial",
        reason: "7-day Growth trial expired; account returned to Free with data preserved.",
      });
      rawPlan = "free";
      state = "free";
    }
  }

  // 2. Check scheduled period-end cancellation whose period has passed (fallback if webhook delayed)
  const periodEnd = subRow?.currentPeriodEnd ?? user.bachsCurrentPeriodEnd ?? null;
  const cancelAtPeriodEnd = subRow?.cancelAtPeriodEnd ?? user.bachsCancelAtPeriodEnd ?? false;
  if (
    !suspended &&
    cancelAtPeriodEnd &&
    periodEnd &&
    periodEnd.getTime() <= now.getTime() &&
    ["active", "canceling", "past_due", "trialing"].includes(state)
  ) {
    // Only expire locally if significantly past period end (2h buffer for renewal/cancel webhook)
    if (now.getTime() - periodEnd.getTime() > 2 * 60 * 60_000) {
      await connection
        .update(users)
        .set({
          plan: "free",
          subscriptionState: "expired",
          bachsSubscriptionStatus: "canceled",
          planUpdatedAt: now,
        })
        .where(eq(users.id, userId));
      if (subRow) {
        await connection
          .update(subscriptions)
          .set({ status: "expired", canceledAt: now })
          .where(eq(subscriptions.id, subRow.id));
      }
      await pauseSchedulesAboveLimit(userId, 0, connection);
      await connection.insert(subscriptionEntitlementHistory).values({
        userId,
        previousPlan: rawPlan,
        newPlan: "free",
        previousState: state,
        newState: "expired",
        source: "system",
        reason: "Subscription billing period ended after scheduled cancellation.",
      });
      rawPlan = "free";
      state = "expired";
    }
  }

  // 3. Determine effective plan and dunning restrictions
  const pastDueSince = subRow?.pastDueSince ?? user.pastDueSince ?? null;
  const gracePeriodEndsAt = subRow?.gracePeriodEndsAt ?? user.gracePeriodEndsAt ?? null;
  const isPastDueState = state === "past_due" || state === "payment_failed";

  let paidFeaturesRestricted = false;
  if (isPastDueState && pastDueSince) {
    const daysPastDue = (now.getTime() - pastDueSince.getTime()) / 86_400_000;
    if (daysPastDue >= DUNNING_POLICY.restrictPaidFeaturesDays) {
      paidFeaturesRestricted = true;
    }
  }
  if (isPastDueState && gracePeriodEndsAt && now.getTime() >= gracePeriodEndsAt.getTime()) {
    paidFeaturesRestricted = true;
  }

  const isTrialActive =
    !suspended &&
    activeTrial !== null &&
    activeTrial.status === "active" &&
    activeTrial.expiresAt.getTime() > now.getTime() &&
    !user.bachsSubscriptionId;

  let effectivePlan: Plan = rawPlan;
  if (suspended) {
    effectivePlan = "free";
    state = "suspended";
  } else if (isTrialActive) {
    effectivePlan = "growth";
    state = "trialing";
  } else if (state === "canceled" || state === "expired") {
    effectivePlan = "free";
  } else if (paidFeaturesRestricted) {
    effectivePlan = "free";
  }

  const baseDef = PLAN_CATALOG[effectivePlan] ?? PLAN_CATALOG.free;
  const limits: EffectiveLimits = {
    monthlyCredits: baseDef.monthlyCredits,
    maxLeadsPerSearch: baseDef.maxLeadsPerSearch,
    maxBusinesses: baseDef.maxBusinesses,
    maxSeats: baseDef.maxSeats,
    maxActiveSchedules: baseDef.maxActiveSchedules,
    allowedScheduleFrequencies: baseDef.allowedScheduleFrequencies,
    connectedAppsLimit: baseDef.connectedAppsLimit,
    searchModes: baseDef.searchModes,
    features: { ...baseDef.features },
  };

  // Honor grandfathered Pro commitments if present and not downgraded/suspended
  if (effectivePlan === "pro" && user.legacyProEntitlement && !paidFeaturesRestricted && !suspended) {
    limits.monthlyCredits = user.legacyProEntitlement.monthlyCreditsOverride;
    if (user.legacyProEntitlement.maxLeadsOverride != null) {
      limits.maxLeadsPerSearch = user.legacyProEntitlement.maxLeadsOverride;
    }
  }

  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    role: isAdminUser(user) ? "admin" : "user",
    effectivePlan,
    rawPlan,
    subscriptionState: state,
    billingInterval: (subRow?.billingInterval ?? user.billingInterval ?? null) as BillingInterval | null,
    currentPeriodStart: subRow?.currentPeriodStart ?? user.bachsCurrentPeriodStart ?? null,
    currentPeriodEnd: periodEnd,
    cancelAtPeriodEnd,
    pastDueSince,
    gracePeriodEndsAt,
    paidFeaturesRestricted,
    suspended,
    suspendedReason: user.suspendedReason ?? null,
    bachsCustomerId: user.bachsCustomerId ?? null,
    bachsSubscriptionId: user.bachsSubscriptionId ?? null,
    bachsProductId: user.bachsProductId ?? null,
    bachsSubscriptionStatus: user.bachsSubscriptionStatus ?? null,
    trial: activeTrial
      ? {
          id: activeTrial.id,
          status: activeTrial.status,
          startedAt: activeTrial.startedAt,
          expiresAt: activeTrial.expiresAt,
          creditsGranted: activeTrial.creditsGranted,
          creditsRemaining: activeTrial.creditsRemaining,
        }
      : null,
    legacyProEntitlement: user.legacyProEntitlement ?? null,
    limits,
  };
}

export async function pauseSchedulesAboveLimit(userId: number, maxSchedules: number, connection: DbOrTx = db) {
  const active = await connection
    .select({ id: leadSchedules.id })
    .from(leadSchedules)
    .where(and(eq(leadSchedules.userId, userId), eq(leadSchedules.enabled, true)));
  if (active.length <= maxSchedules) return 0;
  const toPause = active.slice(maxSchedules);
  for (const row of toPause) {
    await connection
      .update(leadSchedules)
      .set({
        enabled: false,
        nextRunAt: null,
        lastMessage:
          maxSchedules === 0
            ? "Paused because recurring schedules are not active on your current plan."
            : `Paused because your plan supports up to ${maxSchedules} active schedule${maxSchedules === 1 ? "" : "s"}.`,
      })
      .where(eq(leadSchedules.id, row.id));
  }
  return toPause.length;
}

export function canUseIntegrationProvider(
  entitlements: UserEntitlements,
  provider: IntegrationProvider
): { allowed: boolean; reason?: string; requiredPlan?: Plan } {
  if (entitlements.suspended) {
    return { allowed: false, reason: "Your account is currently suspended. Contact support." };
  }
  if (entitlements.paidFeaturesRestricted) {
    return {
      allowed: false,
      reason: "Your subscription payment is past due. Update your payment method in Billing to restore integrations.",
    };
  }
  const { features } = entitlements.limits;
  if (provider === "hubspot") {
    if (!features.crmSync) {
      return {
        allowed: false,
        reason: "CRM synchronization (HubSpot) is available on Growth and Agency.",
        requiredPlan: "growth",
      };
    }
    return { allowed: true };
  }
  if (provider === "slack") {
    if (!features.slack) {
      return {
        allowed: false,
        reason: "Slack integration is available on Growth and Agency.",
        requiredPlan: "growth",
      };
    }
    return { allowed: true };
  }
  // googlesheets, notion, gmail -> basic integrations (Starter+)
  if (!features.basicIntegrations) {
    return {
      allowed: false,
      reason: "App integrations require Starter or higher. Upgrade your plan to connect apps.",
      requiredPlan: "starter",
    };
  }
  return { allowed: true };
}

export async function assertCanAddBusiness(userId: number, connection: DbOrTx = db) {
  const ent = await resolveUserEntitlements(userId, connection);
  if (ent.suspended) {
    throw new EntitlementError("Your account is suspended. Contact support.", "SUSPENDED", 403);
  }
  // Count every non-failed row: scanning/pending rows reserve a slot too, so
  // parallel in-progress analyses cannot exceed maxBusinesses.
  const [{ total }] = await connection
    .select({ total: count() })
    .from(businesses)
    .where(and(eq(businesses.userId, userId), ne(businesses.status, "failed")));

  if (total >= ent.limits.maxBusinesses) {
    const nextPlan: Plan | undefined =
      ent.effectivePlan === "free" || ent.effectivePlan === "starter"
        ? "growth"
        : ent.effectivePlan === "growth"
          ? "agency"
          : undefined;
    const planName = PLAN_CATALOG[ent.effectivePlan].name;
    const msg = nextPlan
      ? `${planName} supports up to ${ent.limits.maxBusinesses} business${ent.limits.maxBusinesses === 1 ? "" : "es"}. Upgrade to ${PLAN_CATALOG[nextPlan].name} to manage more.`
      : `You've reached the ${planName} limit of ${ent.limits.maxBusinesses} businesses.`;
    throw new EntitlementError(msg, "LIMIT_REACHED", 429, nextPlan);
  }
  return ent;
}

export async function assertCanConnectApp(
  userId: number,
  provider: IntegrationProvider,
  connection: DbOrTx = db
) {
  const ent = await resolveUserEntitlements(userId, connection);
  const check = canUseIntegrationProvider(ent, provider);
  if (!check.allowed) {
    throw new EntitlementError(
      check.reason || "Upgrade your plan to use this integration.",
      ent.paidFeaturesRestricted ? "PAYMENT_PAST_DUE_RESTRICTED" : "PLAN_UPGRADE_REQUIRED",
      403,
      check.requiredPlan
    );
  }

  const limit = ent.limits.connectedAppsLimit;
  if (limit !== null) {
    const existing = await connection
      .select({ provider: userIntegrations.provider, status: userIntegrations.status })
      .from(userIntegrations)
      .where(eq(userIntegrations.userId, userId));
    const current = existing.find((r) => r.provider === provider);
    const otherConnected = existing.filter((r) => r.provider !== provider && r.status === "connected");
    if (otherConnected.length >= limit && current?.status !== "connected") {
      throw new EntitlementError(
        `${PLAN_CATALOG[ent.effectivePlan].name} includes up to ${limit} connected app${limit === 1 ? "" : "s"}. Upgrade to Growth for unlimited integrations.`,
        "LIMIT_REACHED",
        403,
        "growth"
      );
    }
  }
  return ent;
}

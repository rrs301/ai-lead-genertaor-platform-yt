import "server-only";
import { and, eq, isNotNull, or } from "drizzle-orm";
import { db, subscriptionEntitlementHistory, subscriptions, users } from "@/db";
import { resolveBachsProduct } from "@/lib/billing/bachs";
import { lockUserBilling, syncCreditBalanceInTx } from "@/lib/credits";
import { PLAN_CATALOG } from "@/lib/plans-config";

export type LegacyProAuditRow = {
  userId: number;
  email: string;
  currentPlan: string;
  subscriptionState: string;
  bachsSubscriptionId: string | null;
  bachsSubscriptionStatus: string | null;
  bachsProductId: string | null;
  billingInterval: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  legacyProMigratedAt: string | null;
  legacyProEntitlement: {
    originalPlan: "pro";
    mappedTo: "starter" | "growth" | "agency" | "pro";
    cadence: "monthly" | "yearly" | null;
    monthlyCreditsOverride: number;
    maxLeadsOverride: number | null;
    notes: string;
  } | null;
  recommendedAction: string;
};

/**
 * Generates an administrator report of all legacy Pro accounts and historical subscriptions.
 */
export async function getLegacyProMigrationReport(): Promise<LegacyProAuditRow[]> {
  const rows = await db
    .select()
    .from(users)
    .where(
      or(
        eq(users.plan, "pro"),
        isNotNull(users.legacyProMigratedAt),
        eq(users.bachsProductId, process.env.BACHS_PRO_MONTHLY_PRODUCT_ID ?? "__none__"),
        eq(users.bachsProductId, process.env.BACHS_PRO_YEARLY_PRODUCT_ID ?? "__none__")
      )
    );

  return rows.map((u) => {
    const resolved = resolveBachsProduct(u.bachsProductId);
    const resolvedCadence = resolved?.kind === "subscription" ? resolved.cadence : null;
    const activeSub = ["active", "trialing", "past_due"].includes(u.bachsSubscriptionStatus ?? "");
    let recommendedAction = "No action needed";
    if (u.legacyProMigratedAt) {
      recommendedAction = `Migrated (${u.legacyProEntitlement?.mappedTo ?? "pro"})`;
    } else if (!activeSub && u.bachsSubscriptionStatus) {
      recommendedAction = "Canceled/ended legacy Pro — ensure account is on Free";
    } else if (resolvedCadence === "yearly" || u.billingInterval === "yearly") {
      recommendedAction = "Preserve annual Pro commitment -> Growth-equivalent (30 credits/mo, 50 leads/search)";
    } else {
      recommendedAction = "Grandfather Pro -> Starter/Growth-equivalent without silent downgrade";
    }

    return {
      userId: u.id,
      email: u.email,
      currentPlan: u.plan,
      subscriptionState: u.subscriptionState,
      bachsSubscriptionId: u.bachsSubscriptionId,
      bachsSubscriptionStatus: u.bachsSubscriptionStatus,
      bachsProductId: u.bachsProductId,
      billingInterval: u.billingInterval ?? resolvedCadence ?? null,
      currentPeriodEnd: u.bachsCurrentPeriodEnd?.toISOString() ?? null,
      cancelAtPeriodEnd: u.bachsCancelAtPeriodEnd,
      legacyProMigratedAt: u.legacyProMigratedAt?.toISOString() ?? null,
      legacyProEntitlement: u.legacyProEntitlement,
      recommendedAction,
    };
  });
}

/**
 * Safely migrates an existing Pro subscriber without silent downgrade,
 * honoring annual commitments and keeping canceled users on Free.
 */
export async function migrateLegacyProUser(
  userId: number,
  adminUserId?: number
): Promise<{ migrated: boolean; outcome: string }> {
  const now = new Date();
  return db.transaction(async (tx) => {
    await lockUserBilling(tx, userId);
    const [user] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) return { migrated: false, outcome: "User not found." };
    if (user.legacyProMigratedAt) {
      return { migrated: false, outcome: "Already migrated." };
    }
    if (user.plan !== "pro") {
      return { migrated: false, outcome: `User is on ${user.plan}, not legacy pro.` };
    }

    const status = (user.bachsSubscriptionStatus ?? "").toLowerCase();
    // Only an explicitly active/trialing/past_due status with a future period
    // end (or no recorded period end) keeps the grandfathered entitlement.
    // Blank, incomplete, ended or lapsed statuses migrate to Free.
    const periodEnded =
      user.bachsCurrentPeriodEnd !== null && user.bachsCurrentPeriodEnd.getTime() <= now.getTime();
    const isCanceledOrEnded =
      !["active", "trialing", "past_due"].includes(status) || periodEnded;
    const resolved = resolveBachsProduct(user.bachsProductId);
    const resolvedCadence = resolved?.kind === "subscription" ? resolved.cadence : null;
    const cadence = resolvedCadence ?? (user.billingInterval as "monthly" | "yearly" | null) ?? null;

    if (isCanceledOrEnded) {
      await tx
        .update(users)
        .set({
          plan: "free",
          subscriptionState: status === "expired" ? "expired" : "canceled",
          legacyProMigratedAt: now,
          legacyProEntitlement: {
            originalPlan: "pro",
            mappedTo: "pro",
            cadence,
            monthlyCreditsOverride: PLAN_CATALOG.free.monthlyCredits,
            maxLeadsOverride: PLAN_CATALOG.free.maxLeadsPerSearch,
            notes: "Canceled/ended legacy Pro subscription kept on Free entitlement.",
          },
          planUpdatedAt: now,
        })
        .where(eq(users.id, userId));

      await syncCreditBalanceInTx(tx, userId, now);
      await tx.insert(subscriptionEntitlementHistory).values({
        userId,
        previousPlan: "pro",
        newPlan: "free",
        previousState: user.subscriptionState,
        newState: status === "expired" ? "expired" : "canceled",
        source: "migration",
        actorUserId: adminUserId ?? null,
        reason: "Migrated canceled/ended legacy Pro subscriber to Free while preserving billing history.",
      });
      return { migrated: true, outcome: "Moved ended legacy Pro subscription to Free." };
    }

    // Active / annual / manual Pro commitment: preserve without silent downgrade
    const entitlement = {
      originalPlan: "pro" as const,
      mappedTo: "pro" as const,
      cadence,
      monthlyCreditsOverride: cadence === "yearly" ? 40 : 30,
      maxLeadsOverride: 50,
      notes:
        cadence === "yearly"
          ? "Annual legacy Pro commitment preserved with 40 monthly credits and Growth-equivalent features until renewal."
          : "Active legacy Pro commitment grandfathered with 30 monthly credits and Growth-equivalent features.",
    };

    const targetState = user.bachsCancelAtPeriodEnd ? "canceling" : "active";
    await tx
      .update(users)
      .set({
        plan: "pro",
        subscriptionState: targetState,
        billingInterval: cadence,
        legacyProMigratedAt: now,
        legacyProEntitlement: entitlement,
        planUpdatedAt: now,
      })
      .where(and(eq(users.id, userId), eq(users.plan, "pro")));

    if (user.bachsSubscriptionId) {
      await tx
        .insert(subscriptions)
        .values({
          userId,
          planSlug: "pro",
          billingInterval: cadence ?? "monthly",
          status: targetState,
          providerStatus: user.bachsSubscriptionStatus ?? "active",
          bachsSubscriptionId: user.bachsSubscriptionId,
          bachsCustomerId: user.bachsCustomerId ?? `legacy_cust_${userId}`,
          bachsProductId: user.bachsProductId ?? "legacy_pro",
          priceCents: cadence === "yearly" ? 28800 : 2900,
          currency: "USD",
          currentPeriodStart: user.bachsCurrentPeriodStart ?? user.planUpdatedAt,
          currentPeriodEnd: user.bachsCurrentPeriodEnd,
          cancelAtPeriodEnd: user.bachsCancelAtPeriodEnd,
        })
        .onConflictDoNothing({ target: subscriptions.bachsSubscriptionId });
    }

    await syncCreditBalanceInTx(tx, userId, now);
    await tx.insert(subscriptionEntitlementHistory).values({
      userId,
      previousPlan: "pro",
      newPlan: "pro",
      previousState: user.subscriptionState,
      newState: targetState,
      source: "migration",
      actorUserId: adminUserId ?? null,
      reason: entitlement.notes,
      metadata: entitlement,
    });

    return { migrated: true, outcome: entitlement.notes };
  });
}

import "server-only";
import { createHash } from "node:crypto";
import { and, asc, desc, eq, gt, lte, sql } from "drizzle-orm";
import {
  creditBalances,
  creditLedgerEntries,
  creditReservations,
  db,
  subscriptionEntitlementHistory,
  subscriptions,
  topupPurchases,
  trialClaims,
  trials,
  users,
  type TopupAllocation,
} from "@/db";
import {
  EntitlementError,
  pauseSchedulesAboveLimit,
  resolveUserEntitlements,
  type DbOrTx,
  type PlanTransaction,
  type UserEntitlements,
} from "@/lib/entitlements";
import { getCreditCost, PLAN_CATALOG, TOPUP_EXPIRY_MONTHS, topupPackRangeLabel, TRIAL_CONFIG, type Plan } from "@/lib/plans-config";
import { syncWorkspaceAccountForUser } from "@/lib/databuddy-accounts";

export type CreditSummary = {
  monthlyLimit: number;
  monthlyRemaining: number;
  monthlyUsed: number;
  monthlyPeriodStart: string;
  monthlyPeriodEnd: string;
  trialGranted: number;
  trialRemaining: number;
  trialExpiresAt: string | null;
  purchasedRemaining: number;
  reservedCredits: number;
  totalAvailable: number;
  activeTopups: {
    id: string;
    creditsGranted: number;
    creditsRemaining: number;
    purchasedAt: string;
    expiresAt: string;
  }[];
};

export async function lockUserBilling(tx: PlanTransaction, userId: number) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('lead-quota:' || ${String(userId)}))`);
}

export function normalizeEmailForTrial(email: string): string {
  const clean = email.trim().toLowerCase();
  const atIndex = clean.lastIndexOf("@");
  if (atIndex <= 0) return clean;
  let local = clean.slice(0, atIndex);
  const domain = clean.slice(atIndex + 1);
  if (domain === "gmail.com" || domain === "googlemail.com") {
    const plus = local.indexOf("+");
    if (plus !== -1) local = local.slice(0, plus);
    local = local.replace(/\./g, "");
    return `${local}@gmail.com`;
  }
  const plus = local.indexOf("+");
  if (plus !== -1) local = local.slice(0, plus);
  return `${local}@${domain}`;
}

export function hashNormalizedEmail(email: string): string {
  return createHash("sha256").update(normalizeEmailForTrial(email)).digest("hex");
}

function addUtcMonths(date: Date, months: number): Date {
  const d = new Date(date.getTime());
  const targetMonth = d.getUTCMonth() + months;
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(targetMonth);
  const maxDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, maxDay));
  return d;
}

function currentMonthlyCycleBounds(anchor: Date | null, now: Date): { start: Date; end: Date } {
  if (!anchor) {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0));
    return { start, end };
  }
  let start = new Date(anchor.getTime());
  if (start.getTime() > now.getTime()) {
    // Anchor in future -> use 1-month backwards
    start = addUtcMonths(start, -1);
  }
  let end = addUtcMonths(start, 1);
  let guard = 0;
  while (end.getTime() <= now.getTime() && guard < 120) {
    start = end;
    end = addUtcMonths(start, 1);
    guard++;
  }
  return { start, end };
}

function totalAvailableFromRow(row: {
  monthlyCreditsRemaining: number;
  trialCreditsRemaining: number;
  purchasedCreditsRemaining: number;
}) {
  return (
    Math.max(0, row.monthlyCreditsRemaining) +
    Math.max(0, row.trialCreditsRemaining) +
    Math.max(0, row.purchasedCreditsRemaining)
  );
}

/**
 * Ensures the user's credit balance row exists, expires stale top-up packs (12-month expiry),
 * and advances monthly credit allowance cycles cleanly.
 * Must be called inside a transaction holding `lockUserBilling` when mutating credits.
 */
export async function syncCreditBalanceInTx(
  tx: PlanTransaction,
  userId: number,
  now = new Date(),
  preloadedEnt?: UserEntitlements
) {
  const ent = preloadedEnt ?? (await resolveUserEntitlements(userId, tx, now));
  const isTrialing = ent.subscriptionState === "trialing" && ent.trial !== null && ent.trial.status === "active";

  // During a Growth trial, monthly subscription allowance stays at Free (0 extra paid monthly credits)
  // because the trial grants 10 dedicated trial credits tracked separately.
  const targetMonthlyLimit = isTrialing
    ? PLAN_CATALOG.free.monthlyCredits
    : ent.limits.monthlyCredits;

  const anchor = ent.currentPeriodStart ?? null;
  const bounds = currentMonthlyCycleBounds(anchor, now);

  let [balance] = await tx
    .select()
    .from(creditBalances)
    .where(eq(creditBalances.userId, userId))
    .limit(1);

  if (!balance) {
    const trialRemaining = isTrialing ? ent.trial!.creditsRemaining : 0;
    const [activeTopupSum] = await tx
      .select({ total: sql<number>`coalesce(sum(${topupPurchases.creditsRemaining}), 0)::int` })
      .from(topupPurchases)
      .where(and(eq(topupPurchases.userId, userId), eq(topupPurchases.status, "active"), gt(topupPurchases.expiresAt, now)));

    const purchasedRemaining = activeTopupSum?.total ?? 0;

    [balance] = await tx
      .insert(creditBalances)
      .values({
        userId,
        monthlyCreditsLimit: targetMonthlyLimit,
        monthlyCreditsRemaining: targetMonthlyLimit,
        monthlyPeriodStart: bounds.start,
        monthlyPeriodEnd: bounds.end,
        trialCreditsRemaining: trialRemaining,
        purchasedCreditsRemaining: purchasedRemaining,
        reservedCredits: 0,
      })
      .returning();

    await tx
      .insert(creditLedgerEntries)
      .values({
        userId,
        bucket: "monthly",
        entryType: "monthly_grant",
        amount: targetMonthlyLimit,
        balanceAfter: totalAvailableFromRow(balance),
        reason: `Initial ${PLAN_CATALOG[ent.effectivePlan].name} monthly credit allocation.`,
        idempotencyKey: `monthly-init:${userId}:${bounds.start.toISOString().slice(0, 10)}`,
      })
      .onConflictDoNothing();
  }

  // 1. Expire any 12-month top-up purchases past their expiry date
  const expiredTopups = await tx
    .select()
    .from(topupPurchases)
    .where(
      and(
        eq(topupPurchases.userId, userId),
        eq(topupPurchases.status, "active"),
        lte(topupPurchases.expiresAt, now)
      )
    );

  for (const topup of expiredTopups) {
    await tx
      .update(topupPurchases)
      .set({ status: "expired", expiredProcessedAt: now })
      .where(eq(topupPurchases.id, topup.id));

    if (topup.creditsRemaining > 0) {
      const nextPurchased = Math.max(0, balance.purchasedCreditsRemaining - topup.creditsRemaining);
      [balance] = await tx
        .update(creditBalances)
        .set({ purchasedCreditsRemaining: nextPurchased })
        .where(eq(creditBalances.userId, userId))
        .returning();

      await tx
        .insert(creditLedgerEntries)
        .values({
          userId,
          bucket: "topup",
          entryType: "topup_expire",
          amount: -topup.creditsRemaining,
          balanceAfter: totalAvailableFromRow(balance),
          topupId: topup.id,
          reason: `Purchased top-up credits expired after ${TOPUP_EXPIRY_MONTHS} months.`,
          idempotencyKey: `topup-expire:${topup.id}`,
        })
        .onConflictDoNothing();
    }
  }

  // 2. Sync trial balance if trial expired or ended
  const expectedTrialRemaining = isTrialing ? ent.trial!.creditsRemaining : 0;
  if (balance.trialCreditsRemaining !== expectedTrialRemaining) {
    const diff = expectedTrialRemaining - balance.trialCreditsRemaining;
    [balance] = await tx
      .update(creditBalances)
      .set({ trialCreditsRemaining: expectedTrialRemaining })
      .where(eq(creditBalances.userId, userId))
      .returning();

    if (diff < 0 && !isTrialing) {
      await tx
        .insert(creditLedgerEntries)
        .values({
          userId,
          bucket: "trial",
          entryType: "trial_expire",
          amount: diff,
          balanceAfter: totalAvailableFromRow(balance),
          reason: "Unused Growth trial credits expired at end of trial.",
          idempotencyKey: `trial-expire:${userId}:${ent.trial?.id ?? "none"}`,
        })
        .onConflictDoNothing();
    }
  }

  // 3. Advance monthly billing cycle if the current period ended
  if (now.getTime() >= balance.monthlyPeriodEnd.getTime()) {
    const prevRemaining = balance.monthlyCreditsRemaining;
    // Never shorten the cycle by adopting anchor bounds that end at or before
    // the stored period end (that double-grants inside one paid month after a
    // mid-cycle anchor shift). Advance one month from the stored period.
    let nextStart = bounds.start;
    let nextEnd = bounds.end;
    if (nextEnd.getTime() <= balance.monthlyPeriodEnd.getTime()) {
      nextStart = balance.monthlyPeriodEnd;
      nextEnd = addUtcMonths(nextStart, 1);
    }
    [balance] = await tx
      .update(creditBalances)
      .set({
        monthlyCreditsLimit: targetMonthlyLimit,
        monthlyCreditsRemaining: targetMonthlyLimit,
        monthlyPeriodStart: nextStart,
        monthlyPeriodEnd: nextEnd,
      })
      .where(eq(creditBalances.userId, userId))
      .returning();

    await tx
      .insert(creditLedgerEntries)
      .values({
        userId,
        bucket: "monthly",
        entryType: "monthly_reset",
        amount: targetMonthlyLimit - prevRemaining,
        balanceAfter: totalAvailableFromRow(balance),
        reason: `Monthly search credit reset (${PLAN_CATALOG[ent.effectivePlan].name}: ${targetMonthlyLimit} credits).`,
        idempotencyKey: `monthly-reset:${userId}:${nextStart.toISOString()}`,
      })
      .onConflictDoNothing();
  } else if (balance.monthlyCreditsLimit !== targetMonthlyLimit) {
    // Plan entitlement changed mid-cycle: adjust monthly limit safely
    let nextRemaining = balance.monthlyCreditsRemaining;
    if (targetMonthlyLimit > balance.monthlyCreditsLimit) {
      nextRemaining += targetMonthlyLimit - balance.monthlyCreditsLimit;
    } else {
      nextRemaining = Math.min(nextRemaining, targetMonthlyLimit);
    }
    const delta = nextRemaining - balance.monthlyCreditsRemaining;
    [balance] = await tx
      .update(creditBalances)
      .set({
        monthlyCreditsLimit: targetMonthlyLimit,
        monthlyCreditsRemaining: nextRemaining,
        // Migrate the stored cycle onto the subscription anchor clock at plan
        // change (no grant): otherwise the reset fires on the old calendar
        // period end and double-grants inside the first anchored month.
        ...(anchor ? { monthlyPeriodStart: bounds.start, monthlyPeriodEnd: bounds.end } : {}),
      })
      .where(eq(creditBalances.userId, userId))
      .returning();

    if (delta !== 0) {
      await tx
        .insert(creditLedgerEntries)
        .values({
          userId,
          bucket: "monthly",
          entryType: "monthly_grant",
          amount: delta,
          balanceAfter: totalAvailableFromRow(balance),
          reason: `Plan entitlement updated to ${PLAN_CATALOG[ent.effectivePlan].name}.`,
          idempotencyKey: `plan-sync:${userId}:${ent.effectivePlan}:${balance.monthlyPeriodStart.toISOString()}:${targetMonthlyLimit}:${delta}`,
        })
        .onConflictDoNothing();
    }
  }

  return { balance, entitlements: ent };
}

export async function getCreditSummary(userId: number, now = new Date()): Promise<CreditSummary> {
  return db.transaction(async (tx) => {
    await lockUserBilling(tx, userId);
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

    return {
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
      totalAvailable: totalAvailableFromRow(balance),
      activeTopups: activeTopups.map((t) => ({
        id: t.id,
        creditsGranted: t.creditsGranted,
        creditsRemaining: t.creditsRemaining,
        purchasedAt: t.purchasedAt.toISOString(),
        expiresAt: t.expiresAt.toISOString(),
      })),
    };
  });
}

/**
 * Atomically reserves search credits before starting a lead run.
 * Consumption order:
 *   - Monthly plan credits first (or Trial credits first while trialing, then Free monthly if any)
 *   - Purchased top-up credits last (FIFO by earliest expiry)
 */
export async function reserveCreditsForRun(
  tx: PlanTransaction,
  params: { userId: number; runId: string; mode: "quick" | "deep"; now?: Date }
) {
  const now = params.now ?? new Date();
  await lockUserBilling(tx, params.userId);
  const { balance, entitlements } = await syncCreditBalanceInTx(tx, params.userId, now);

  if (entitlements.suspended) {
    throw new EntitlementError("Your account is suspended. Contact support.", "SUSPENDED", 403);
  }
  if (entitlements.paidFeaturesRestricted && params.mode === "deep") {
    throw new EntitlementError(
      "Your subscription is past due. Update your payment method in Billing to restore Deep search.",
      "PAYMENT_PAST_DUE_RESTRICTED",
      403
    );
  }
  if (params.mode === "deep" && !entitlements.limits.features.deepSearch) {
    throw new EntitlementError(
      "Deep search uses 3 credits and is available on Starter, Growth, and Agency plans.",
      "PLAN_UPGRADE_REQUIRED",
      403,
      "starter"
    );
  }

  const cost = getCreditCost(params.mode);
  const available = totalAvailableFromRow(balance);
  if (available < cost) {
    const modeNote = params.mode === "deep" ? "Deep search uses 3 credits because it performs additional discovery work. " : "";
    throw new EntitlementError(
      `${modeNote}You need ${cost} search credit${cost === 1 ? "" : "s"} to run this search, and you have ${available} remaining. Upgrade your plan or purchase a credit pack (${topupPackRangeLabel()}) to continue.`,
      "INSUFFICIENT_CREDITS",
      429
    );
  }

  let needed = cost;
  let fromMonthly = 0;
  let fromTrial = 0;
  let fromTopup = 0;
  const topupAllocations: TopupAllocation[] = [];

  const isTrialing = entitlements.subscriptionState === "trialing" && balance.trialCreditsRemaining > 0;

  if (isTrialing) {
    fromTrial = Math.min(needed, balance.trialCreditsRemaining);
    needed -= fromTrial;
    if (needed > 0) {
      fromMonthly = Math.min(needed, balance.monthlyCreditsRemaining);
      needed -= fromMonthly;
    }
  } else {
    fromMonthly = Math.min(needed, balance.monthlyCreditsRemaining);
    needed -= fromMonthly;
    if (needed > 0 && balance.trialCreditsRemaining > 0) {
      fromTrial = Math.min(needed, balance.trialCreditsRemaining);
      needed -= fromTrial;
    }
  }

  if (needed > 0) {
    const packs = await tx
      .select()
      .from(topupPurchases)
      .where(
        and(
          eq(topupPurchases.userId, params.userId),
          eq(topupPurchases.status, "active"),
          gt(topupPurchases.creditsRemaining, 0),
          gt(topupPurchases.expiresAt, now)
        )
      )
      .orderBy(asc(topupPurchases.expiresAt));

    for (const pack of packs) {
      if (needed <= 0) break;
      const take = Math.min(needed, pack.creditsRemaining);
      if (take <= 0) continue;
      const nextPackRemaining = pack.creditsRemaining - take;
      await tx
        .update(topupPurchases)
        .set({
          creditsRemaining: nextPackRemaining,
          status: nextPackRemaining === 0 ? "depleted" : "active",
        })
        .where(eq(topupPurchases.id, pack.id));
      topupAllocations.push({ topupId: pack.id, amount: take });
      fromTopup += take;
      needed -= take;
    }
  }

  if (needed > 0) {
    throw new EntitlementError(
      "Unable to reserve credits cleanly. Refresh your billing balance and try again.",
      "INSUFFICIENT_CREDITS",
      429
    );
  }

  const nextMonthly = balance.monthlyCreditsRemaining - fromMonthly;
  const nextTrial = balance.trialCreditsRemaining - fromTrial;
  const nextPurchased = balance.purchasedCreditsRemaining - fromTopup;

  const [updatedBalance] = await tx
    .update(creditBalances)
    .set({
      monthlyCreditsRemaining: nextMonthly,
      trialCreditsRemaining: nextTrial,
      purchasedCreditsRemaining: nextPurchased,
      reservedCredits: balance.reservedCredits + cost,
    })
    .where(eq(creditBalances.userId, params.userId))
    .returning();

  if (fromTrial > 0 && entitlements.trial) {
    await tx
      .update(trials)
      .set({ creditsRemaining: Math.max(0, entitlements.trial.creditsRemaining - fromTrial) })
      .where(eq(trials.id, entitlements.trial.id));
  }

  const [reservation] = await tx
    .insert(creditReservations)
    .values({
      userId: params.userId,
      runId: params.runId,
      searchMode: params.mode,
      creditsReserved: cost,
      fromMonthly,
      fromTrial,
      fromTopup,
      topupAllocations,
      status: "reserved",
    })
    .returning();

  const bucket = fromMonthly > 0 ? "monthly" : fromTrial > 0 ? "trial" : "topup";
  await tx.insert(creditLedgerEntries).values({
    userId: params.userId,
    bucket,
    entryType: "reserve",
    amount: -cost,
    balanceAfter: totalAvailableFromRow(updatedBalance),
    runId: params.runId,
    reservationId: reservation.id,
    reason: `Reserved ${cost} credit${cost === 1 ? "" : "s"} for ${params.mode} search.`,
    idempotencyKey: `reserve:${params.runId}`,
    metadata: { fromMonthly, fromTrial, fromTopup, topupAllocations },
  });

  return { reservation, balance: updatedBalance, entitlements };
}

/**
 * Refunds `refundAmount` credits back to the user's buckets in reverse priority
 * (top-up first, then trial, then monthly) so purchased credits are protected first.
 */
async function refundReservationBuckets(
  tx: PlanTransaction,
  reservation: typeof creditReservations.$inferSelect,
  refundAmount: number,
  reason: string,
  now: Date
) {
  let left = Math.min(refundAmount, reservation.creditsReserved);
  if (left <= 0) return;

  let toTopup = Math.min(left, reservation.fromTopup);
  left -= toTopup;
  const toTrial = Math.min(left, reservation.fromTrial);
  left -= toTrial;
  const toMonthly = Math.min(left, reservation.fromMonthly);

  // Restore topup packs in reverse order
  if (toTopup > 0) {
    let restoreTopupLeft = toTopup;
    for (const alloc of [...reservation.topupAllocations].reverse()) {
      if (restoreTopupLeft <= 0) break;
      const restore = Math.min(restoreTopupLeft, alloc.amount);
      const [pack] = await tx.select().from(topupPurchases).where(eq(topupPurchases.id, alloc.topupId)).limit(1);
      if (pack && pack.status !== "refunded" && pack.expiresAt.getTime() > now.getTime()) {
        await tx
          .update(topupPurchases)
          .set({
            creditsRemaining: pack.creditsRemaining + restore,
            status: "active",
          })
          .where(eq(topupPurchases.id, pack.id));
      } else {
        // Pack expired while run was in flight — do not restore expired topup balance
        toTopup -= restore;
      }
      restoreTopupLeft -= restore;
    }
  }

  const [balance] = await tx
    .select()
    .from(creditBalances)
    .where(eq(creditBalances.userId, reservation.userId))
    .limit(1);

  if (!balance) return;

  const [trialRow] = toTrial > 0
    ? await tx.select().from(trials).where(eq(trials.userId, reservation.userId)).limit(1)
    : [];
  const trialActive = trialRow && trialRow.status === "active" && trialRow.expiresAt.getTime() > now.getTime();
  const actualTrialRefund = trialActive ? toTrial : 0;

  if (actualTrialRefund > 0 && trialRow) {
    await tx
      .update(trials)
      .set({ creditsRemaining: trialRow.creditsRemaining + actualTrialRefund })
      .where(eq(trials.id, trialRow.id));
  }

  // A reservation from a prior monthly cycle must not regenerate credits in
  // the new cycle (the cycle already reset to the full new limit).
  const monthlyRestore =
    reservation.createdAt.getTime() >= balance.monthlyPeriodStart.getTime() ? toMonthly : 0;
  const nextMonthly = Math.min(balance.monthlyCreditsLimit, balance.monthlyCreditsRemaining + monthlyRestore);
  const nextTrial = balance.trialCreditsRemaining + actualTrialRefund;
  const nextPurchased = balance.purchasedCreditsRemaining + toTopup;
  const totalRefunded = toTopup + actualTrialRefund + (nextMonthly - balance.monthlyCreditsRemaining);

  const [updated] = await tx
    .update(creditBalances)
    .set({
      monthlyCreditsRemaining: nextMonthly,
      trialCreditsRemaining: nextTrial,
      purchasedCreditsRemaining: nextPurchased,
      reservedCredits: Math.max(0, balance.reservedCredits - reservation.creditsReserved),
    })
    .where(eq(creditBalances.userId, reservation.userId))
    .returning();

  if (totalRefunded > 0) {
    await tx
      .insert(creditLedgerEntries)
      .values({
        userId: reservation.userId,
        bucket: toTopup > 0 ? "topup" : actualTrialRefund > 0 ? "trial" : "monthly",
        entryType: "refund",
        amount: totalRefunded,
        balanceAfter: totalAvailableFromRow(updated),
        runId: reservation.runId,
        reservationId: reservation.id,
        reason,
        idempotencyKey: `refund:${reservation.runId}`,
      })
      .onConflictDoNothing();
  }
}

export type RunSettlementOutcome = {
  status: "succeeded" | "failed";
  mode: "quick" | "deep";
  leadsFound: number;
  deepComputerUsed?: boolean;
  stopRequested?: boolean;
  failureReason?: string | null;
};

/**
 * Settles a run's credit reservation after completion or failure.
 * Rules:
 *  - Succeeded quick search (or deep search where cloud computer ran): finalizes full reservation (even if 0 leads found).
 *  - Succeeded deep search where cloud computer never ran (fell back to quick web): consumes 1 credit, refunds 2 credits.
 *  - Failed search with 0 leads found (and not user-stopped): full refund.
 *  - Failed search after user stopped or after leads were saved: finalizes used credits (or 1 credit if deep computer never ran).
 */
export async function settleRunReservation(
  runId: string,
  outcome: RunSettlementOutcome,
  connection?: PlanTransaction
): Promise<{ creditsConsumed: number; creditsRefunded: number }> {
  const exec = async (tx: PlanTransaction) => {
    const [reservation] = await tx
      .select()
      .from(creditReservations)
      .where(eq(creditReservations.runId, runId))
      .limit(1);

    if (!reservation || reservation.status !== "reserved") {
      return {
        creditsConsumed: reservation?.creditsFinalized ?? 0,
        creditsRefunded: reservation?.creditsRefunded ?? 0,
      };
    }

    await lockUserBilling(tx, reservation.userId);
    const [fresh] = await tx
      .select()
      .from(creditReservations)
      .where(eq(creditReservations.id, reservation.id))
      .limit(1);

    if (!fresh || fresh.status !== "reserved") {
      return {
        creditsConsumed: fresh?.creditsFinalized ?? 0,
        creditsRefunded: fresh?.creditsRefunded ?? 0,
      };
    }

    const now = new Date();
    let refundAmount = 0;
    let refundReason: string | null = null;

    if (outcome.status === "failed") {
      if (outcome.leadsFound === 0 && !outcome.stopRequested) {
        refundAmount = fresh.creditsReserved;
        refundReason = outcome.failureReason
          ? `Refunded after qualifying failure: ${outcome.failureReason}`
          : "Refunded after qualifying run failure before lead discovery.";
      } else if (outcome.mode === "deep" && outcome.deepComputerUsed === false && fresh.creditsReserved > 1) {
        refundAmount = fresh.creditsReserved - 1;
        refundReason = "Deep browser phase did not run; refunded 2-credit deep surcharge.";
      }
    } else if (outcome.mode === "deep" && outcome.deepComputerUsed === false && fresh.creditsReserved > 1) {
      refundAmount = fresh.creditsReserved - 1;
      refundReason = "Deep browser phase did not run; refunded 2-credit deep surcharge.";
    }

    const consumed = Math.max(0, fresh.creditsReserved - refundAmount);
    const nextStatus =
      refundAmount >= fresh.creditsReserved
        ? "refunded"
        : refundAmount > 0
          ? "partially_refunded"
          : "consumed";

    if (refundAmount > 0) {
      await refundReservationBuckets(tx, fresh, refundAmount, refundReason ?? "Qualifying credit refund.", now);
    } else {
      const [balance] = await tx
        .select()
        .from(creditBalances)
        .where(eq(creditBalances.userId, fresh.userId))
        .limit(1);

      if (balance) {
        const [updated] = await tx
          .update(creditBalances)
          .set({ reservedCredits: Math.max(0, balance.reservedCredits - fresh.creditsReserved) })
          .where(eq(creditBalances.userId, fresh.userId))
          .returning();

        await tx
          .insert(creditLedgerEntries)
          .values({
            userId: fresh.userId,
            bucket: fresh.fromMonthly > 0 ? "monthly" : fresh.fromTrial > 0 ? "trial" : "topup",
            entryType: "finalize",
            amount: 0,
            balanceAfter: totalAvailableFromRow(updated),
            runId,
            reservationId: fresh.id,
            reason: `Finalized ${consumed} credit${consumed === 1 ? "" : "s"} for ${outcome.mode} search.`,
            idempotencyKey: `finalize:${runId}`,
          })
          .onConflictDoNothing();
      }
    }

    await tx
      .update(creditReservations)
      .set({
        creditsFinalized: consumed,
        creditsRefunded: refundAmount,
        status: nextStatus,
        refundReason,
        finalizedAt: now,
      })
      .where(eq(creditReservations.id, fresh.id));

    return { creditsConsumed: consumed, creditsRefunded: refundAmount };
  };

  return connection ? exec(connection) : db.transaction(exec);
}

/**
 * Grants one-time purchased top-up credits idempotently.
 *
 * `credits` and `amountCents` are required: with more than one pack size a
 * defaulted credit count would silently grant the wrong pack for a payment
 * that succeeded.
 */
export async function grantTopupCreditsInTx(
  tx: PlanTransaction,
  params: {
    userId: number;
    paymentTransactionId: string | null;
    bachsPaymentId: string;
    bachsCheckoutId?: string | null;
    credits: number;
    amountCents: number;
    currency?: string;
    now?: Date;
  }
): Promise<{ granted: boolean; topupId?: string; expiresAt?: Date }> {
  if (!Number.isInteger(params.credits) || params.credits <= 0) {
    throw new Error("Top-up grant requires a positive integer credit count.");
  }
  const now = params.now ?? new Date();
  const credits = params.credits;
  const amountCents = params.amountCents;
  const currency = params.currency ?? "USD";
  const expiresAt = addUtcMonths(now, TOPUP_EXPIRY_MONTHS);

  await lockUserBilling(tx, params.userId);
  await syncCreditBalanceInTx(tx, params.userId, now);

  const [inserted] = await tx
    .insert(topupPurchases)
    .values({
      userId: params.userId,
      paymentTransactionId: params.paymentTransactionId,
      bachsPaymentId: params.bachsPaymentId,
      bachsCheckoutId: params.bachsCheckoutId ?? null,
      creditsGranted: credits,
      creditsRemaining: credits,
      amountCents,
      currency,
      purchasedAt: now,
      expiresAt,
      status: "active",
    })
    .onConflictDoNothing({ target: topupPurchases.bachsPaymentId })
    .returning();

  if (!inserted) {
    return { granted: false };
  }

  const [balance] = await tx
    .select()
    .from(creditBalances)
    .where(eq(creditBalances.userId, params.userId))
    .limit(1);

  const [updated] = await tx
    .update(creditBalances)
    .set({
      purchasedCreditsRemaining: (balance?.purchasedCreditsRemaining ?? 0) + credits,
    })
    .where(eq(creditBalances.userId, params.userId))
    .returning();

  await tx.insert(creditLedgerEntries).values({
    userId: params.userId,
    bucket: "topup",
    entryType: "topup_purchase",
    amount: credits,
    balanceAfter: totalAvailableFromRow(updated),
    topupId: inserted.id,
    paymentTransactionId: params.paymentTransactionId,
    reason: `Purchased ${credits}-credit top-up pack (expires ${expiresAt.toISOString().slice(0, 10)}).`,
    idempotencyKey: `topup:${params.bachsPaymentId}`,
    metadata: { amountCents, currency, expiresAt: expiresAt.toISOString() },
  });

  return { granted: true, topupId: inserted.id, expiresAt };
}

/**
 * Starts the 7-day, 10-credit Growth trial (no card required, no auto-conversion).
 * Prevents repeat claims via persistent normalized email hash check.
 */
export async function startFreeGrowthTrial(userId: number, now = new Date()) {
  const result = await db.transaction(async (tx) => {
    await lockUserBilling(tx, userId);
    const [user] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) throw new EntitlementError("Account not found.", "LIMIT_REACHED", 404);
    if (user.suspendedAt) throw new EntitlementError("Account is suspended.", "SUSPENDED", 403);

    if (user.bachsSubscriptionId && ["active", "trialing", "past_due", "canceling"].includes(user.subscriptionState)) {
      throw new EntitlementError("You already have an active subscription.", "LIMIT_REACHED", 409);
    }

    const [existingTrial] = await tx.select().from(trials).where(eq(trials.userId, userId)).limit(1);
    if (existingTrial) {
      throw new EntitlementError(
        "Your account has already used its 7-day Growth trial.",
        "LIMIT_REACHED",
        409
      );
    }

    const [priorSub] = await tx
      .select({ id: subscriptions.id })
      .from(subscriptions)
      .where(eq(subscriptions.userId, userId))
      .limit(1);
    if (priorSub) {
      throw new EntitlementError(
        "The free Growth trial is only available for accounts without prior paid subscriptions.",
        "LIMIT_REACHED",
        409
      );
    }

    const emailHash = hashNormalizedEmail(user.email);
    const [claimed] = await tx
      .insert(trialClaims)
      .values({ normalizedEmailHash: emailHash, firstUserId: user.id, claimedAt: now })
      .onConflictDoNothing()
      .returning();

    if (!claimed) {
      throw new EntitlementError(
        "A free Growth trial has already been claimed for this email address.",
        "LIMIT_REACHED",
        409
      );
    }

    const expiresAt = new Date(now.getTime() + TRIAL_CONFIG.durationDays * 24 * 60 * 60_000);
    const [trial] = await tx
      .insert(trials)
      .values({
        userId: user.id,
        normalizedEmailHash: emailHash,
        planSlug: TRIAL_CONFIG.plan,
        status: "active",
        creditsGranted: TRIAL_CONFIG.totalCredits,
        creditsRemaining: TRIAL_CONFIG.totalCredits,
        startedAt: now,
        expiresAt,
      })
      .returning();

    await tx
      .update(users)
      .set({
        plan: "growth",
        subscriptionState: "trialing",
        planUpdatedAt: now,
      })
      .where(eq(users.id, user.id));

    await syncCreditBalanceInTx(tx, user.id, now);
    const [updatedBalance] = await tx
      .update(creditBalances)
      .set({ trialCreditsRemaining: TRIAL_CONFIG.totalCredits })
      .where(eq(creditBalances.userId, user.id))
      .returning();

    await tx.insert(creditLedgerEntries).values({
      userId: user.id,
      bucket: "trial",
      entryType: "trial_grant",
      amount: TRIAL_CONFIG.totalCredits,
      balanceAfter: totalAvailableFromRow(updatedBalance),
      reason: `Started ${TRIAL_CONFIG.durationDays}-day Growth trial with ${TRIAL_CONFIG.totalCredits} trial credits.`,
      idempotencyKey: `trial-start:${trial.id}`,
      metadata: { expiresAt: expiresAt.toISOString() },
    });

    await tx.insert(subscriptionEntitlementHistory).values({
      userId: user.id,
      previousPlan: user.plan,
      newPlan: "growth",
      previousState: user.subscriptionState,
      newState: "trialing",
      source: "trial",
      reason: "Customer activated 7-day free Growth trial (no card required).",
      metadata: { expiresAt: expiresAt.toISOString(), credits: TRIAL_CONFIG.totalCredits },
    });

    return { trial, expiresAt };
  });
  // The trial moved this account to growth/trialing — publish the new
  // account traits. Best effort; the throttled catch-all sync on the next
  // visit covers a miss.
  void syncWorkspaceAccountForUser(userId);
  return result;
}

export async function isTrialEligible(userId: number): Promise<{ eligible: boolean; reason?: string }> {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) return { eligible: false, reason: "Account not found." };
  if (user.plan !== "free" || user.bachsSubscriptionId) {
    return { eligible: false, reason: "Available on Free accounts without a subscription." };
  }
  const [existingTrial] = await db.select({ id: trials.id }).from(trials).where(eq(trials.userId, userId)).limit(1);
  if (existingTrial) return { eligible: false, reason: "Trial already used." };
  const [priorSub] = await db
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(eq(subscriptions.userId, userId))
    .limit(1);
  if (priorSub) return { eligible: false, reason: "Account has prior paid subscription." };
  const emailHash = hashNormalizedEmail(user.email);
  const [claim] = await db
    .select({ normalizedEmailHash: trialClaims.normalizedEmailHash })
    .from(trialClaims)
    .where(eq(trialClaims.normalizedEmailHash, emailHash))
    .limit(1);
  if (claim) return { eligible: false, reason: "Trial already claimed for this email." };
  return { eligible: true };
}

/**
 * Admin-only auditable credit adjustment (grant or remove).
 */
export async function adminAdjustCredits(params: {
  adminUserId: number;
  targetUserId: number;
  delta: number;
  bucket: "monthly" | "topup";
  reason: string;
  expiryMonths?: number;
}) {
  if (!Number.isInteger(params.delta) || params.delta === 0) {
    throw new Error("Credit adjustment must be a non-zero integer.");
  }
  if (!params.reason.trim()) {
    throw new Error("An audit reason is required for credit adjustments.");
  }
  const now = new Date();
  return db.transaction(async (tx) => {
    await lockUserBilling(tx, params.targetUserId);
    const { balance } = await syncCreditBalanceInTx(tx, params.targetUserId, now);

    if (params.delta > 0 && params.bucket === "topup") {
      const expiresAt = addUtcMonths(now, params.expiryMonths ?? TOPUP_EXPIRY_MONTHS);
      const [topup] = await tx
        .insert(topupPurchases)
        .values({
          userId: params.targetUserId,
          creditsGranted: params.delta,
          creditsRemaining: params.delta,
          amountCents: 0,
          currency: "USD",
          purchasedAt: now,
          expiresAt,
          status: "active",
        })
        .returning();

      const [updated] = await tx
        .update(creditBalances)
        .set({ purchasedCreditsRemaining: balance.purchasedCreditsRemaining + params.delta })
        .where(eq(creditBalances.userId, params.targetUserId))
        .returning();

      await tx.insert(creditLedgerEntries).values({
        userId: params.targetUserId,
        bucket: "admin",
        entryType: "admin_grant",
        amount: params.delta,
        balanceAfter: totalAvailableFromRow(updated),
        topupId: topup.id,
        adminUserId: params.adminUserId,
        reason: params.reason.trim(),
        idempotencyKey: `admin-grant:${topup.id}`,
      });
      return updated;
    }

    // Monthly grant or deduction
    let nextMonthly = balance.monthlyCreditsRemaining;
    let nextPurchased = balance.purchasedCreditsRemaining;
    let actualDelta = params.delta;

    if (params.delta > 0) {
      nextMonthly += params.delta;
    } else {
      let toDeduct = Math.abs(params.delta);
      const fromMonthly = Math.min(toDeduct, nextMonthly);
      nextMonthly -= fromMonthly;
      toDeduct -= fromMonthly;

      if (toDeduct > 0) {
        const packs = await tx
          .select()
          .from(topupPurchases)
          .where(
            and(
              eq(topupPurchases.userId, params.targetUserId),
              eq(topupPurchases.status, "active"),
              gt(topupPurchases.creditsRemaining, 0)
            )
          )
          .orderBy(desc(topupPurchases.expiresAt));
        for (const pack of packs) {
          if (toDeduct <= 0) break;
          const take = Math.min(toDeduct, pack.creditsRemaining);
          const rem = pack.creditsRemaining - take;
          await tx
            .update(topupPurchases)
            .set({ creditsRemaining: rem, status: rem === 0 ? "depleted" : "active" })
            .where(eq(topupPurchases.id, pack.id));
          nextPurchased -= take;
          toDeduct -= take;
        }
      }
      actualDelta = -(Math.abs(params.delta) - toDeduct);
    }

    const [updated] = await tx
      .update(creditBalances)
      .set({
        monthlyCreditsRemaining: nextMonthly,
        purchasedCreditsRemaining: nextPurchased,
      })
      .where(eq(creditBalances.userId, params.targetUserId))
      .returning();

    await tx.insert(creditLedgerEntries).values({
      userId: params.targetUserId,
      bucket: "admin",
      entryType: actualDelta >= 0 ? "admin_grant" : "admin_deduct",
      amount: actualDelta,
      balanceAfter: totalAvailableFromRow(updated),
      adminUserId: params.adminUserId,
      reason: params.reason.trim(),
      idempotencyKey: `admin-adj:${params.targetUserId}:${now.getTime()}:${Math.random().toString(36).slice(2, 8)}`,
    });

    return updated;
  });
}

export async function listCreditLedger(userId: number, limit = 50) {
  return db
    .select()
    .from(creditLedgerEntries)
    .where(eq(creditLedgerEntries.userId, userId))
    .orderBy(desc(creditLedgerEntries.createdAt))
    .limit(limit);
}

/**
 * Ensures schedules above plan limit are paused if entitlements dropped.
 */
export async function enforceScheduleLimitForPlan(userId: number, plan: Plan, connection: DbOrTx = db) {
  const max = PLAN_CATALOG[plan].maxActiveSchedules;
  return pauseSchedulesAboveLimit(userId, max, connection);
}

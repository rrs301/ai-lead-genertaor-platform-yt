import "server-only";
import { and, asc, desc, eq, inArray, isNotNull, lt } from "drizzle-orm";
import { checkoutSessions, db } from "@/db";
import { isBachsConfigured } from "@/lib/billing/bachs";
import { recordPaymentHistory } from "@/lib/billing/payment-history";
import {
  canTransition,
  describePaymentState,
  type PaymentState,
} from "@/lib/billing/payment-state";
import { fetchCheckoutSnapshot } from "@/lib/billing/verify";
import { processBachsWebhookEvent } from "@/lib/billing/subscriptions";

/** Checkouts in these states can still change. Terminal states are never scanned. */
export const OPEN_CHECKOUT_STATES: PaymentState[] = [
  "created",
  "initiated",
  "pending",
  "processing",
  "requires_action",
  "requires_review",
];

/** How long a checkout may stay open before the recovery job looks at it. */
export const STALE_CHECKOUT_MINUTES = Number(process.env.BILLING_PENDING_CHECKOUT_MINUTES ?? "15");

export type PendingCheckoutRow = typeof checkoutSessions.$inferSelect;

/**
 * Builds a deterministic, internally sourced event so a recovered payment uses
 * the exact same, already-tested fulfilment path as a webhook. The stable id
 * makes repeated reconciliation runs idempotent.
 */
function recoveredEvent(row: PendingCheckoutRow, snapshot: Awaited<ReturnType<typeof fetchCheckoutSnapshot>>) {
  const amount = snapshot.ok ? snapshot.snapshot.amountCents : null;
  const currency = snapshot.ok ? snapshot.snapshot.currency : null;
  return {
    id: `evt_reconcile_${row.bachsCheckoutId}`,
    type: "checkout.completed",
    created_at: new Date().toISOString(),
    data: {
      checkout_id: row.bachsCheckoutId,
      status: "completed",
      payment_status: "paid",
      payment_id: snapshot.ok ? snapshot.snapshot.paymentId ?? undefined : undefined,
      amount: amount != null ? (amount / 100).toFixed(2) : undefined,
      currency: currency ?? row.currency,
      metadata: {
        user_id: String(row.userId),
        kind: row.kind,
        ...(row.planSlug ? { plan_slug: row.planSlug } : {}),
        ...(row.billingInterval ? { billing_interval: row.billingInterval } : {}),
        source: "reconciliation",
      },
    },
  } as unknown as Parameters<typeof processBachsWebhookEvent>[0];
}

export type CheckoutCheckResult = {
  checkoutId: string;
  state: PaymentState;
  changed: boolean;
  message: string;
  recovered: boolean;
};

/**
 * Asks Bachs for the real status of one stored checkout and applies it safely.
 * Grants an entitlement only through the verified fulfilment path.
 */
const CHECKOUT_CHECK_COOLDOWN_MS = 10_000;

export async function checkCheckout(row: PendingCheckoutRow): Promise<CheckoutCheckResult> {
  const checkoutRef = row.bachsCheckoutId;
  // Cooldown: repeated status polls must not each hit the provider API.
  if (row.lastCheckedAt && Date.now() - row.lastCheckedAt.getTime() < CHECKOUT_CHECK_COOLDOWN_MS) {
    return {
      checkoutId: row.bachsCheckoutId ?? row.id,
      state: row.status as PaymentState,
      changed: false,
      recovered: false,
      message: describePaymentState(row.status as PaymentState) ?? "Payment status pending.",
    };
  }
  if (!checkoutRef || !isBachsConfigured()) {
    return {
      checkoutId: row.bachsCheckoutId ?? row.id,
      state: row.status as PaymentState,
      changed: false,
      recovered: false,
      message: "Payment status cannot be checked right now.",
    };
  }

  const fetched = await fetchCheckoutSnapshot(checkoutRef);
  if (!fetched.ok) {
    await db
      .update(checkoutSessions)
      .set({ lastCheckedAt: new Date() })
      .where(eq(checkoutSessions.id, row.id));
    return {
      checkoutId: checkoutRef,
      state: row.status as PaymentState,
      changed: false,
      recovered: false,
      message:
        fetched.reason === "unavailable"
          ? "The payment provider did not answer. Your payment is safe; try again in a minute."
          : "This payment could not be found at the provider yet.",
    };
  }

  const snapshot = fetched.snapshot;
  const nextState = snapshot.state;

  // Payment confirmed at the provider but no webhook: recover it through the
  // verified fulfilment path, exactly once.
  if (nextState === "succeeded" && row.status !== "succeeded") {
    await processBachsWebhookEvent(recoveredEvent(row, fetched));
    const [fresh] = await db
      .select({ status: checkoutSessions.status })
      .from(checkoutSessions)
      .where(eq(checkoutSessions.id, row.id))
      .limit(1);
    const recovered = fresh?.status === "succeeded";
    return {
      checkoutId: checkoutRef,
      state: "succeeded",
      changed: recovered,
      recovered,
      message: recovered
        ? "Payment confirmed. Your plan is active."
        : "Payment confirmed at the provider; applying it may take a moment.",
    };
  }

  if (canTransition(row.status as PaymentState, nextState) && nextState !== row.status) {
    const applied = await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(checkoutSessions)
        .set({
          status: nextState,
          providerStatus: snapshot.providerStatus,
          paymentStatus: snapshot.paymentStatus,
          lastCheckedAt: new Date(),
        })
        .where(and(eq(checkoutSessions.id, row.id), eq(checkoutSessions.status, row.status)))
        .returning({ id: checkoutSessions.id });
      if (!updated) return false;
      await recordPaymentHistory(tx, {
        entityType: "checkout",
        entityId: row.id,
        userId: row.userId,
        fromState: row.status,
        toState: nextState,
        source: "reconcile",
        reason: "Status refreshed from the payment provider.",
        dedupeKey: `checkout:${row.id}:${nextState}:${snapshot.paymentId ?? snapshot.providerStatus ?? "none"}`,
      });
      return true;
    });
    return {
      checkoutId: checkoutRef,
      state: nextState,
      changed: applied === true,
      recovered: false,
      message: describePaymentState(nextState),
    };
  }

  await db
    .update(checkoutSessions)
    .set({
      providerStatus: snapshot.providerStatus,
      paymentStatus: snapshot.paymentStatus,
      lastCheckedAt: new Date(),
    })
    .where(eq(checkoutSessions.id, row.id));

  return {
    checkoutId: checkoutRef,
    state: nextState,
    changed: false,
    recovered: false,
    message: describePaymentState(nextState),
  };
}

/**
 * Recovers stale open checkouts. Expired timers never mark a payment failed:
 * only the provider can move a payment to a terminal state.
 */
export async function reconcilePendingCheckouts(options: {
  now?: Date;
  olderThanMinutes?: number;
  limit?: number;
  userId?: number;
} = {}) {
  const now = options.now ?? new Date();
  const olderThanMinutes = options.olderThanMinutes ?? STALE_CHECKOUT_MINUTES;
  const cutoff = new Date(now.getTime() - olderThanMinutes * 60_000);

  const rows = await db
    .select()
    .from(checkoutSessions)
    .where(
      and(
        inArray(checkoutSessions.status, OPEN_CHECKOUT_STATES),
        isNotNull(checkoutSessions.bachsCheckoutId),
        lt(checkoutSessions.createdAt, cutoff),
        ...(options.userId ? [eq(checkoutSessions.userId, options.userId)] : [])
      )
    )
    // Oldest first: a newest-first window can be starved by one user's fresh
    // abandoned sessions, leaving older tenants' payments unrecovered.
    .orderBy(asc(checkoutSessions.createdAt))
    .limit(options.limit ?? 50);

  let recovered = 0;
  let updated = 0;
  let unresolved = 0;

  for (const row of rows) {
    try {
      const result = await checkCheckout(row);
      if (result.recovered) recovered += 1;
      else if (result.changed) updated += 1;
      else unresolved += 1;
    } catch (error) {
      unresolved += 1;
      console.error("[billing] Pending checkout check failed", row.id, error instanceof Error ? error.message : error);
    }
  }

  return { scanned: rows.length, recovered, updated, unresolved };
}

/** Latest checkouts for one user, so the UI can show a pending payment. */
export async function getRecentCheckouts(userId: number, limit = 5) {
  return db
    .select()
    .from(checkoutSessions)
    .where(eq(checkoutSessions.userId, userId))
    .orderBy(desc(checkoutSessions.createdAt))
    .limit(limit);
}

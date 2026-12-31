import "server-only";
import { paymentStatusHistory } from "@/db";
import type { PlanTransaction } from "@/lib/entitlements";
import { isNoOpTransition, type PaymentState } from "@/lib/billing/payment-state";

export type PaymentHistoryEntry = {
  entityType: "checkout" | "payment";
  entityId: string;
  userId?: number | null;
  fromState?: PaymentState | string | null;
  toState: PaymentState | string;
  source: "webhook" | "verification" | "checkout" | "reconcile" | "admin";
  reason?: string | null;
  providerEventId?: string | null;
  /** Stable key: the same event or check can never write the row twice. */
  dedupeKey: string;
  metadata?: Record<string, unknown>;
};

/**
 * Writes one audit row for a state move. Repeated webhook deliveries and
 * repeated reconciliation runs use the same dedupe key, so the trail stays
 * accurate without double rows.
 */
export async function recordPaymentHistory(tx: PlanTransaction, entry: PaymentHistoryEntry) {
  if (entry.fromState && isNoOpTransition(entry.fromState as PaymentState, entry.toState as PaymentState) && entry.source === "webhook") {
    // A webhook that repeats the current state adds no information.
    if (!entry.providerEventId) return;
  }
  await tx
    .insert(paymentStatusHistory)
    .values({
      entityType: entry.entityType,
      entityId: entry.entityId,
      userId: entry.userId ?? null,
      fromState: entry.fromState ?? null,
      toState: entry.toState,
      source: entry.source,
      reason: entry.reason ?? null,
      providerEventId: entry.providerEventId ?? null,
      dedupeKey: entry.dedupeKey,
      metadata: entry.metadata ?? {},
    })
    .onConflictDoNothing();
}

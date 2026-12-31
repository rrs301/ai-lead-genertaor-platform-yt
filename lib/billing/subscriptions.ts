import "server-only";
import type { WebhookEvent } from "@bachs/sdk";
import { and, desc, eq, inArray, isNotNull, lt, or } from "drizzle-orm";
import { z } from "zod";
import {
  bachsWebhookEvents,
  billingCustomers,
  checkoutSessions,
  creditBalances,
  creditLedgerEntries,
  db,
  paymentTransactions,
  subscriptionEntitlementHistory,
  subscriptions,
  topupPurchases,
  trials,
  users,
} from "@/db";
import {
  getBachs,
  isBachsConfigured,
  resolveBachsProduct,
  resolveTopupPackFrom,
} from "@/lib/billing/bachs";
import { sendBillingEmailOnce } from "@/lib/billing/emails";
import { recordPaymentHistory } from "@/lib/billing/payment-history";
import { verifyCheckoutPayment, type VerificationResult } from "@/lib/billing/verify";
import {
  grantTopupCreditsInTx,
  lockUserBilling,
  syncCreditBalanceInTx,
} from "@/lib/credits";
import {
  pauseSchedulesAboveLimit,
  type PlanTransaction,
} from "@/lib/entitlements";
import { createNotification } from "@/lib/notifications";
import {
  DUNNING_POLICY,
  formatUsdCents,
  isPublicPlan,
  PLAN_CATALOG,
  PLAN_PERIOD_MONTHS,
  PLAN_RANK,
  TOPUP_EXPIRY_MONTHS,
  topupPriceCentsSet,
  type Plan,
  type SubscriptionState,
} from "@/lib/plans-config";

const subscriptionPayloadSchema = z
  .object({
    subscription_id: z.string().optional(),
    id: z.string().optional(),
    customer: z
      .object({
        customer_id: z.string().min(1),
        email: z.string().optional(),
        name: z.string().optional(),
      })
      .passthrough(),
    product_id: z.string().min(1),
    status: z.string().min(1),
    amount: z.union([z.string(), z.number()]).optional(),
    currency: z.string().optional(),
    current_period_start: z.string().nullable().optional(),
    current_period_end: z.string().nullable().optional(),
    cancel_at_period_end: z.boolean().optional(),
    canceled_at: z.string().nullable().optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough();

const invoicePayloadSchema = z
  .object({
    invoice_id: z.string().min(1),
    payment_id: z.string().optional(),
    subscription: z.object({ subscription_id: z.string().min(1) }).nullable().optional(),
    subscription_id: z.string().nullable().optional(),
    customer: z
      .object({
        customer_id: z.string().min(1),
        email: z.string().optional(),
        name: z.string().optional(),
      })
      .passthrough(),
    status: z.string().optional(),
    total: z.union([z.string(), z.number()]).optional(),
    amount: z.union([z.string(), z.number()]).optional(),
    currency: z.string().optional(),
    attempt_count: z.number().optional(),
    next_payment_attempt: z.string().nullable().optional(),
    product_id: z.string().optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough();

const paymentPayloadSchema = z
  .object({
    payment_id: z.string().optional(),
    id: z.string().optional(),
    charge_id: z.string().optional(),
    checkout_id: z.string().nullable().optional(),
    subscription_id: z.string().nullable().optional(),
    invoice_id: z.string().nullable().optional(),
    product_id: z.string().nullable().optional(),
    customer: z
      .object({
        customer_id: z.string().optional(),
        id: z.string().optional(),
        email: z.string().optional(),
        name: z.string().optional(),
      })
      .passthrough()
      .optional(),
    customer_id: z.string().optional(),
    status: z.string().optional(),
    // checkout.completed carries payment_status: paid | no_payment_required.
    payment_status: z.string().optional(),
    amount: z.union([z.string(), z.number()]).optional(),
    currency: z.string().optional(),
    billing_reason: z.string().optional(),
    failure_code: z.string().nullable().optional(),
    failure_message: z.string().nullable().optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough();

function parseCents(raw: string | number | null | undefined, fallback = 0): number {
  if (raw == null) return fallback;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.round(num * 100);
}

function parseDateSafe(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isFinite(d.getTime()) ? d : null;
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

/** Money label for the currency the customer actually paid in. */
function formatMoney(cents: number, currency: string): string {
  const code = currency.toUpperCase();
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${code}`;
  }
}

export function mapProviderStatusToState(
  providerStatus: string,
  cancelAtPeriodEnd: boolean
): SubscriptionState {
  const s = providerStatus.toLowerCase();
  if (s === "active") return cancelAtPeriodEnd ? "canceling" : "active";
  if (s === "trialing") return cancelAtPeriodEnd ? "canceling" : "trialing";
  if (s === "past_due") return "past_due";
  if (s === "unpaid" || s === "payment_failed") return "payment_failed";
  if (s === "canceled" || s === "cancelled") return "canceled";
  if (s === "expired" || s === "incomplete_expired") return "expired";
  // Unknown/non-paid statuses (incomplete, paused, ...) must not entitle.
  return "expired";
}

function isEntitledProviderStatus(state: SubscriptionState): boolean {
  return ["active", "trialing", "past_due", "payment_failed", "canceling"].includes(state);
}

async function resolveUserIdFromIdentifiers(
  tx: PlanTransaction,
  params: {
    metadataUserId?: unknown;
    customerId?: string | null;
    subscriptionId?: string | null;
    checkoutId?: string | null;
  }
): Promise<number | null> {
  const parsedMetaId = Number(params.metadataUserId);
  if (Number.isSafeInteger(parsedMetaId) && parsedMetaId > 0) {
    const [u] = await tx.select({ id: users.id }).from(users).where(eq(users.id, parsedMetaId)).limit(1);
    if (u) return u.id;
  }
  if (params.checkoutId) {
    const [cs] = await tx
      .select({ userId: checkoutSessions.userId })
      .from(checkoutSessions)
      .where(eq(checkoutSessions.bachsCheckoutId, params.checkoutId))
      .limit(1);
    if (cs) return cs.userId;
  }
  const conditions = [];
  if (params.customerId) conditions.push(eq(users.bachsCustomerId, params.customerId));
  if (params.subscriptionId) conditions.push(eq(users.bachsSubscriptionId, params.subscriptionId));
  if (conditions.length) {
    const [u] = await tx.select({ id: users.id }).from(users).where(or(...conditions)).limit(1);
    if (u) return u.id;
  }
  if (params.customerId) {
    const [bc] = await tx
      .select({ userId: billingCustomers.userId })
      .from(billingCustomers)
      .where(eq(billingCustomers.bachsCustomerId, params.customerId))
      .limit(1);
    if (bc) return bc.userId;
  }
  return null;
}

async function upsertBillingCustomer(
  tx: PlanTransaction,
  userId: number,
  customerId: string,
  email?: string,
  name?: string
) {
  const [user] = await tx
    .select({ email: users.email, name: users.name })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) return;
  await tx
    .insert(billingCustomers)
    .values({
      userId,
      bachsCustomerId: customerId,
      email: email || user.email,
      name: name ?? user.name,
    })
    .onConflictDoUpdate({
      target: billingCustomers.userId,
      set: {
        bachsCustomerId: customerId,
        ...(email ? { email } : {}),
        ...(name !== undefined ? { name } : {}),
        updatedAt: new Date(),
      },
    });
}

async function createInAppBillingNotice(params: {
  userId: number;
  kind: "billing_payment_failed" | "billing_payment_received" | "billing_notice";
  dedupeKey: string;
  title: string;
  body: string;
}) {
  try {
    await createNotification({
      userId: params.userId,
      kind: params.kind,
      dedupeKey: params.dedupeKey,
      title: params.title,
      body: params.body,
      href: "/billing",
    });
  } catch (err) {
    console.warn("[billing] Could not create in-app notification:", (err as Error).message);
  }
}

/**
 * Processes an authenticated Bachs webhook event idempotently with full audit trail.
 */
export async function processBachsWebhookEvent(
  event: WebhookEvent,
  options: { isReplay?: boolean } = {}
): Promise<{ status: "processed" | "duplicate" | "ignored"; reason?: string }> {
  const eventDate = new Date(event.created_at);
  const safeEventDate = Number.isFinite(eventDate.getTime()) ? eventDate : new Date();

  // Atomically claim event record
  const [inserted] = await db
    .insert(bachsWebhookEvents)
    .values({
      id: event.id,
      type: event.type,
      eventCreatedAt: safeEventDate,
      processingStatus: "processing",
      attempts: 1,
      payload: event.data,
    })
    .onConflictDoNothing({ target: bachsWebhookEvents.id })
    .returning();

  if (!inserted) {
    const [existing] = await db
      .select()
      .from(bachsWebhookEvents)
      .where(eq(bachsWebhookEvents.id, event.id))
      .limit(1);

    if (!existing) return { status: "duplicate" };

    if (!options.isReplay && (existing.processingStatus === "processed" || existing.processingStatus === "ignored")) {
      return { status: "duplicate" };
    }

    // Re-claim failed/stale-processing events (or explicit replay). A claim
    // stuck in "processing" past the handler budget is reclaimable: the
    // original worker is gone and the retry/replay must not return duplicate.
    const staleProcessing = and(
      eq(bachsWebhookEvents.processingStatus, "processing"),
      lt(bachsWebhookEvents.receivedAt, new Date(Date.now() - 15 * 60_000))
    );
    const [reclaimed] = await db
      .update(bachsWebhookEvents)
      .set({
        processingStatus: "processing",
        attempts: existing.attempts + 1,
        errorMessage: null,
        receivedAt: new Date(),
      })
      .where(
        and(
          eq(bachsWebhookEvents.id, event.id),
          options.isReplay
            ? or(inArray(bachsWebhookEvents.processingStatus, ["failed", "ignored", "received", "processed"]), staleProcessing)
            : or(eq(bachsWebhookEvents.processingStatus, "failed"), staleProcessing)
        )
      )
      .returning();

    if (!reclaimed) {
      return { status: "duplicate" };
    }
  }

  let relatedUserId: number | null = null;
  let relatedCustomerId: string | null = null;
  let relatedSubscriptionId: string | null = null;

  try {
    const outcome = await dispatchWebhookHandler(event, safeEventDate, (meta) => {
      relatedUserId = meta.userId ?? relatedUserId;
      relatedCustomerId = meta.customerId ?? relatedCustomerId;
      relatedSubscriptionId = meta.subscriptionId ?? relatedSubscriptionId;
    });

    await db
      .update(bachsWebhookEvents)
      .set({
        processingStatus: outcome.status,
        relatedUserId,
        relatedCustomerId,
        relatedSubscriptionId,
        errorMessage: outcome.reason ?? null,
        completedAt: new Date(),
      })
      .where(eq(bachsWebhookEvents.id, event.id));

    return outcome;
  } catch (err) {
    const message = err instanceof Error ? err.message.slice(0, 500) : "Webhook processing failed.";
    await db
      .update(bachsWebhookEvents)
      .set({
        processingStatus: "failed",
        relatedUserId,
        relatedCustomerId,
        relatedSubscriptionId,
        errorMessage: message,
      })
      .where(eq(bachsWebhookEvents.id, event.id));
    throw err;
  }
}

async function dispatchWebhookHandler(
  event: WebhookEvent,
  eventDate: Date,
  setMeta: (meta: { userId?: number | null; customerId?: string | null; subscriptionId?: string | null }) => void
): Promise<{ status: "processed" | "ignored"; reason?: string }> {
  // 1. Subscription lifecycle events
  if (
    event.type === "customer.subscription.created" ||
    event.type === "customer.subscription.updated" ||
    event.type === "customer.subscription.deleted" ||
    event.type === "customer.subscription.canceled" ||
    event.type === "customer.subscription.expired" ||
    event.type === "customer.subscription.past_due" ||
    event.type === "customer.subscription.active"
  ) {
    const parsed = subscriptionPayloadSchema.safeParse(event.data);
    if (!parsed.success) {
      return { status: "ignored", reason: "Malformed subscription event payload." };
    }
    const subId = parsed.data.subscription_id ?? parsed.data.id;
    const customerId = parsed.data.customer.customer_id;
    if (!subId) return { status: "ignored", reason: "Missing subscription_id." };
    setMeta({ customerId, subscriptionId: subId });

    const resolvedProduct = resolveBachsProduct(parsed.data.product_id);
    if (!resolvedProduct || resolvedProduct.kind !== "subscription") {
      return { status: "ignored", reason: `Unconfigured Bachs subscription product ${parsed.data.product_id}.` };
    }

    const result = await db.transaction(async (tx) => {
      const userId = await resolveUserIdFromIdentifiers(tx, {
        metadataUserId: parsed.data.metadata?.user_id,
        customerId,
        subscriptionId: subId,
      });
      if (!userId) return { status: "ignored" as const, reason: "No matching user found.", postEffects: [] as (() => Promise<void>)[] };
      setMeta({ userId });

      await lockUserBilling(tx, userId);
      const [user] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user) return { status: "ignored" as const, reason: "User deleted.", postEffects: [] as (() => Promise<void>)[] };

      if (user.bachsSubscriptionUpdatedAt && user.bachsSubscriptionUpdatedAt.getTime() > eventDate.getTime()) {
        return { status: "ignored" as const, reason: "Stale out-of-order subscription event.", postEffects: [] as (() => Promise<void>)[] };
      }

      if (
        user.bachsSubscriptionId &&
        user.bachsSubscriptionId !== subId &&
        !event.type.endsWith(".created")
      ) {
        return {
          status: "ignored" as const,
          reason: `Event for superseded subscription ${subId}.`,
          postEffects: [] as (() => Promise<void>)[],
        };
      }

      await upsertBillingCustomer(tx, userId, customerId, parsed.data.customer.email, parsed.data.customer.name);

      const cancelAtPeriodEnd = parsed.data.cancel_at_period_end ?? false;
      const nextState = mapProviderStatusToState(parsed.data.status, cancelAtPeriodEnd);
      const entitled = isEntitledProviderStatus(nextState);
      const nextPlan: Plan = entitled ? resolvedProduct.plan : "free";
      const periodStart = parseDateSafe(parsed.data.current_period_start) ?? user.bachsCurrentPeriodStart ?? eventDate;
      const periodEnd = parseDateSafe(parsed.data.current_period_end);
      const canceledAt = parseDateSafe(parsed.data.canceled_at) ?? (nextState === "canceled" ? eventDate : null);

      const [existingSub] = await tx
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.bachsSubscriptionId, subId))
        .limit(1);

      const isNowPastDue = nextState === "past_due" || nextState === "payment_failed";
      const pastDueSince = isNowPastDue ? existingSub?.pastDueSince ?? user.pastDueSince ?? eventDate : null;
      const gracePeriodEndsAt =
        isNowPastDue && pastDueSince
          ? existingSub?.gracePeriodEndsAt ??
            new Date(pastDueSince.getTime() + DUNNING_POLICY.gracePeriodDays * 24 * 60 * 60_000)
          : null;

      const priceCents = parseCents(
        parsed.data.amount,
        resolvedProduct.cadence === "monthly"
          ? PLAN_CATALOG[resolvedProduct.plan].monthlyPriceCents
          : PLAN_CATALOG[resolvedProduct.plan].annualTotalCents
      );

      await tx
        .insert(subscriptions)
        .values({
          userId,
          planSlug: resolvedProduct.plan,
          billingInterval: resolvedProduct.cadence,
          status: nextState,
          providerStatus: parsed.data.status,
          bachsSubscriptionId: subId,
          bachsCustomerId: customerId,
          bachsProductId: parsed.data.product_id,
          priceCents,
          currency: (parsed.data.currency || "USD").toUpperCase(),
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd,
          canceledAt,
          pastDueSince,
          gracePeriodEndsAt,
          dunningStage: isNowPastDue ? existingSub?.dunningStage ?? 0 : 0,
          lastEventCreatedAt: eventDate,
        })
        .onConflictDoUpdate({
          target: subscriptions.bachsSubscriptionId,
          set: {
            planSlug: resolvedProduct.plan,
            billingInterval: resolvedProduct.cadence,
            status: nextState,
            providerStatus: parsed.data.status,
            bachsProductId: parsed.data.product_id,
            priceCents,
            currentPeriodStart: periodStart,
            currentPeriodEnd: periodEnd,
            cancelAtPeriodEnd,
            canceledAt,
            pastDueSince,
            gracePeriodEndsAt,
            dunningStage: isNowPastDue ? existingSub?.dunningStage ?? 0 : 0,
            lastEventCreatedAt: eventDate,
            updatedAt: new Date(),
          },
        });

      const previousPlan = user.plan;
      const previousState = user.subscriptionState;
      const previousSubId = user.bachsSubscriptionId;

      await tx
        .update(users)
        .set({
          plan: nextPlan,
          subscriptionState: nextState,
          billingInterval: entitled ? resolvedProduct.cadence : null,
          planUpdatedAt: new Date(),
          bachsCustomerId: customerId,
          bachsSubscriptionId: subId,
          bachsProductId: parsed.data.product_id,
          bachsSubscriptionStatus: parsed.data.status,
          bachsCurrentPeriodStart: periodStart,
          bachsCurrentPeriodEnd: periodEnd,
          bachsCancelAtPeriodEnd: cancelAtPeriodEnd,
          bachsSubscriptionUpdatedAt: eventDate,
          pastDueSince,
          gracePeriodEndsAt,
        })
        .where(eq(users.id, userId));

      // Convert active free trial cleanly if user subscribed
      const [activeTrial] = await tx
        .select()
        .from(trials)
        .where(and(eq(trials.userId, userId), eq(trials.status, "active")))
        .limit(1);
      if (activeTrial && entitled) {
        await tx
          .update(trials)
          .set({ status: "converted", convertedAt: new Date(), endedAt: new Date() })
          .where(eq(trials.id, activeTrial.id));
      }

      // Mark this subscription's pending checkout sessions succeeded (valid
      // PaymentState); never touch other kinds (e.g. plan_period) sessions.
      await tx
        .update(checkoutSessions)
        .set({ status: "succeeded", completedAt: new Date() })
        .where(
          and(
            eq(checkoutSessions.userId, userId),
            eq(checkoutSessions.kind, "subscription"),
            eq(checkoutSessions.bachsProductId, parsed.data.product_id),
            eq(checkoutSessions.status, "created")
          )
        );

      await syncCreditBalanceInTx(tx, userId, new Date());
      await pauseSchedulesAboveLimit(userId, PLAN_CATALOG[nextPlan].maxActiveSchedules, tx);

      if (previousPlan !== nextPlan || previousState !== nextState) {
        await tx.insert(subscriptionEntitlementHistory).values({
          userId,
          previousPlan,
          newPlan: nextPlan,
          previousState,
          newState: nextState,
          source: "webhook",
          reason: `Bachs event ${event.type} (${parsed.data.status}${cancelAtPeriodEnd ? ", cancel_at_period_end" : ""}).`,
          metadata: { eventId: event.id, subscriptionId: subId, productId: parsed.data.product_id },
        });
      }

      const postEffects: (() => Promise<void>)[] = [];

      // If this new subscription replaced a prior active subscription (upgrade/cadence switch), cancel the old one immediately to prevent double billing.
      const replacesSubId =
        typeof parsed.data.metadata?.replaces_subscription_id === "string"
          ? parsed.data.metadata.replaces_subscription_id
          : previousSubId && previousSubId !== subId
            ? previousSubId
            : null;

      if (replacesSubId && replacesSubId !== subId && entitled && isBachsConfigured()) {
        postEffects.push(async () => {
          try {
            await getBachs().subscriptions.cancel(
              replacesSubId,
              { cancel_at_period_end: false, reason: "replaced_by_plan_change" },
              { idempotencyKey: `replace-cancel-${subId}-${replacesSubId}` }
            );
            await db
              .update(subscriptions)
              .set({ status: "canceled", canceledAt: new Date(), cancelReason: "replaced_by_plan_change" })
              .where(eq(subscriptions.bachsSubscriptionId, replacesSubId));
          } catch (cancelErr) {
            console.warn("[billing] Could not cancel superseded subscription", replacesSubId, (cancelErr as Error).message);
          }
        });
      }

      // Schedule appropriate transactional email notifications
      const newPlanName = PLAN_CATALOG[nextPlan].name;
      const prevPlanName = PLAN_CATALOG[previousPlan].name;
      if (entitled && previousPlan !== nextPlan) {
        const isUpgrade = PLAN_RANK[nextPlan] > PLAN_RANK[previousPlan];
        postEffects.push(async () => {
          await sendBillingEmailOnce({
            userId,
            dedupeKey: `email:plan-change:${event.id}`,
            event: isUpgrade
              ? {
                  type: "subscription_upgraded",
                  previousPlanName: prevPlanName,
                  newPlanName,
                  monthlyCredits: PLAN_CATALOG[nextPlan].monthlyCredits,
                }
              : {
                  type: "subscription_downgraded",
                  previousPlanName: prevPlanName,
                  newPlanName,
                  effectiveDate: new Date(),
                },
          });
        });
      } else if (nextState === "canceling" && previousState !== "canceling") {
        postEffects.push(async () => {
          await sendBillingEmailOnce({
            userId,
            dedupeKey: `email:cancel-scheduled:${event.id}`,
            event: { type: "cancellation_confirmed", planName: newPlanName, immediate: false, periodEnd },
          });
        });
      } else if (nextState === "canceled" && previousState !== "canceled") {
        postEffects.push(async () => {
          await sendBillingEmailOnce({
            userId,
            dedupeKey: `email:canceled:${event.id}`,
            event: {
              type: "cancellation_confirmed",
              planName: prevPlanName,
              immediate: true,
              periodEnd,
            },
          });
        });
      } else if (nextState === "expired" && previousState !== "expired") {
        postEffects.push(async () => {
          await sendBillingEmailOnce({
            userId,
            dedupeKey: `email:expired:${event.id}`,
            event: { type: "subscription_expired", planName: prevPlanName },
          });
        });
      }

      return { status: "processed" as const, postEffects };
    });

    for (const fn of result.postEffects) await fn().catch((e) => console.error("[billing] post-effect error:", e));
    return { status: result.status, reason: "reason" in result ? result.reason : undefined };
  }

  // 2. Invoice events (paid / payment_failed / upcoming)
  if (event.type === "invoice.paid" || event.type === "invoice.payment_failed" || event.type === "invoice.upcoming") {
    const parsed = invoicePayloadSchema.safeParse(event.data);
    if (!parsed.success) {
      return { status: "ignored", reason: "Malformed invoice event payload." };
    }
    const customerId = parsed.data.customer.customer_id;
    const subId = parsed.data.subscription?.subscription_id ?? parsed.data.subscription_id ?? null;
    setMeta({ customerId, subscriptionId: subId });

    const outcome = await db.transaction(async (tx) => {
      const userId = await resolveUserIdFromIdentifiers(tx, {
        metadataUserId: parsed.data.metadata?.user_id,
        customerId,
        subscriptionId: subId,
      });
      if (!userId) return { status: "ignored" as const, reason: "No matching user found.", postEffects: [] as (() => Promise<void>)[] };
      setMeta({ userId });

      await lockUserBilling(tx, userId);
      const [user] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user) return { status: "ignored" as const, reason: "User not found.", postEffects: [] as (() => Promise<void>)[] };

      const [sub] = subId
        ? await tx.select().from(subscriptions).where(eq(subscriptions.bachsSubscriptionId, subId)).limit(1)
        : [];

      const amountCents = parseCents(parsed.data.total ?? parsed.data.amount, sub?.priceCents ?? 0);
      const currency = (parsed.data.currency || "USD").toUpperCase();
      const amountLabel = formatUsdCents(amountCents, { showZeroDecimals: amountCents % 100 === 0 });
      const planName = PLAN_CATALOG[(sub?.planSlug as Plan) || user.plan]?.name ?? "Paid";
      const postEffects: (() => Promise<void>)[] = [];

      if (event.type === "invoice.upcoming") {
        const renewalDate = user.bachsCurrentPeriodEnd ?? new Date(Date.now() + 3 * 86_400_000);
        postEffects.push(async () => {
          await sendBillingEmailOnce({
            userId,
            dedupeKey: `email:upcoming:${parsed.data.invoice_id}`,
            event: { type: "upcoming_renewal", planName, amountLabel, renewalDate },
          });
        });
        return { status: "processed" as const, postEffects };
      }

      const isFailed = event.type === "invoice.payment_failed";
      const paymentId = parsed.data.payment_id || `inv_${parsed.data.invoice_id}_${isFailed ? "fail" : "paid"}`;

      await tx
        .insert(paymentTransactions)
        .values({
          userId,
          subscriptionId: sub?.id ?? null,
          bachsPaymentId: paymentId,
          bachsInvoiceId: parsed.data.invoice_id,
          kind: sub ? "renewal" : "subscription",
          status: isFailed ? "failed" : "succeeded",
          amountCents,
          currency,
          billingReason: isFailed ? "subscription_cycle_failed" : "subscription_cycle",
          attemptCount: parsed.data.attempt_count ?? 1,
          nextRetryAt: parseDateSafe(parsed.data.next_payment_attempt),
          paidAt: isFailed ? null : eventDate,
          failureMessage: isFailed ? "Renewal payment could not be collected." : null,
        })
        .onConflictDoUpdate({
          target: paymentTransactions.bachsPaymentId,
          set: {
            status: isFailed ? "failed" : "succeeded",
            attemptCount: parsed.data.attempt_count ?? 1,
            nextRetryAt: parseDateSafe(parsed.data.next_payment_attempt),
            ...(isFailed ? {} : { paidAt: eventDate, failureMessage: null }),
            updatedAt: new Date(),
          },
        });

      if (isFailed) {
        const pastDueSince = sub?.pastDueSince ?? user.pastDueSince ?? eventDate;
        const graceEnd =
          sub?.gracePeriodEndsAt ??
          user.gracePeriodEndsAt ??
          new Date(pastDueSince.getTime() + DUNNING_POLICY.gracePeriodDays * 86_400_000);

        if (sub) {
          await tx
            .update(subscriptions)
            .set({
              status: "past_due",
              providerStatus: "past_due",
              pastDueSince,
              gracePeriodEndsAt: graceEnd,
            })
            .where(eq(subscriptions.id, sub.id));
        }
        await tx
          .update(users)
          .set({
            subscriptionState: "past_due",
            bachsSubscriptionStatus: "past_due",
            pastDueSince,
            gracePeriodEndsAt: graceEnd,
          })
          .where(eq(users.id, userId));

        await tx.insert(subscriptionEntitlementHistory).values({
          userId,
          previousPlan: user.plan,
          newPlan: user.plan,
          previousState: user.subscriptionState,
          newState: "past_due",
          source: "webhook",
          reason: `Invoice ${parsed.data.invoice_id} payment failed (attempt ${parsed.data.attempt_count ?? 1}).`,
          metadata: { eventId: event.id, invoiceId: parsed.data.invoice_id },
        });

        postEffects.push(async () => {
          await createInAppBillingNotice({
            userId,
            kind: "billing_payment_failed",
            dedupeKey: `billing:${event.id}`,
            title: "Your payment didn't go through",
            body: `Update your payment method to keep your ${planName} subscription active.`,
          });
          await sendBillingEmailOnce({
            userId,
            dedupeKey: `email:payment-failed:${parsed.data.invoice_id}:${parsed.data.attempt_count ?? 1}`,
            event: { type: "payment_failed", amountLabel, planName, graceEnd },
          });
        });
      } else {
        const wasPastDue =
          user.subscriptionState === "past_due" || user.subscriptionState === "payment_failed";
        const restoredState: SubscriptionState = user.bachsCancelAtPeriodEnd ? "canceling" : "active";
        const subPlan = sub?.planSlug && isPublicPlan(sub.planSlug) ? (sub.planSlug as Plan) : null;
        const restoredPlan: Plan = subPlan ?? user.plan;
        // Bind restoration to the actual subscription: it must belong to this
        // user, carry a configured plan, and match the paid amount/currency.
        // Bound to the user's own configured subscription (the signed invoice
        // names that subscription id); amount equality is not required because
        // renewal invoices can legitimately differ from the stored price
        // (proration/price changes), while ownership + plan + currency bind.
        const boundSub =
          sub &&
          sub.userId === userId &&
          subPlan &&
          ((sub.currency?.toUpperCase() ?? currency) === currency);

        if (wasPastDue && boundSub) {
          if (sub) {
            await tx
              .update(subscriptions)
              .set({
                status: restoredState,
                providerStatus: "active",
                pastDueSince: null,
                gracePeriodEndsAt: null,
                dunningStage: 0,
              })
              .where(eq(subscriptions.id, sub.id));
          }
          await tx
            .update(users)
            .set({
              plan: restoredPlan,
              subscriptionState: restoredState,
              bachsSubscriptionStatus: "active",
              pastDueSince: null,
              gracePeriodEndsAt: null,
              planUpdatedAt: new Date(),
            })
            .where(eq(users.id, userId));
          await syncCreditBalanceInTx(tx, userId, new Date());
          await tx.insert(subscriptionEntitlementHistory).values({
            userId,
            previousPlan: user.plan,
            newPlan: restoredPlan,
            previousState: user.subscriptionState,
            newState: restoredState,
            source: "webhook",
            reason: `Invoice ${parsed.data.invoice_id} paid; subscription restored.`,
            metadata: { eventId: event.id, invoiceId: parsed.data.invoice_id },
          });
        }

        postEffects.push(async () => {
          await createInAppBillingNotice({
            userId,
            kind: "billing_payment_received",
            dedupeKey: `billing:${event.id}`,
            title: wasPastDue ? "Subscription restored" : "Payment received",
            body: wasPastDue
              ? `Payment successful. Your ${planName} subscription and paid features have been restored.`
              : `Your ${planName} payment of ${amountLabel} was received.`,
          });
          await sendBillingEmailOnce({
            userId,
            dedupeKey: `email:payment-ok:${parsed.data.invoice_id}`,
            event: {
              type: "payment_successful",
              amountLabel,
              planName,
              periodEnd: user.bachsCurrentPeriodEnd,
              recovered: wasPastDue,
            },
          });
        });
      }

      return { status: "processed" as const, postEffects };
    });

    for (const fn of outcome.postEffects) await fn().catch((e) => console.error("[billing] post-effect error:", e));
    return { status: outcome.status, reason: "reason" in outcome ? outcome.reason : undefined };
  }

  // 3. One-time payments / Top-ups / Refunds / Disputes / Chargebacks
  if (
    event.type.startsWith("payment.") ||
    event.type.startsWith("collection.") ||
    event.type.startsWith("checkout.") ||
    event.type.startsWith("charge.") ||
    event.type.startsWith("dispute.") ||
    event.type.startsWith("chargeback.")
  ) {
    const parsed = paymentPayloadSchema.safeParse(event.data);
    if (!parsed.success) {
      return { status: "ignored", reason: "Malformed payment event payload." };
    }

    const paymentId = parsed.data.payment_id ?? parsed.data.id ?? parsed.data.charge_id ?? event.id;
    const customerId =
      parsed.data.customer?.customer_id ?? parsed.data.customer?.id ?? parsed.data.customer_id ?? null;
    const checkoutId = parsed.data.checkout_id ?? null;
    const subscriptionId = parsed.data.subscription_id ?? null;
    setMeta({ customerId, subscriptionId });

    /** A `$0` or setup-mode checkout completes with no money collected. */
    const explicitlyUnpaid =
      parsed.data.payment_status != null &&
      !["paid", "succeeded"].includes(parsed.data.payment_status.toLowerCase());

    if (event.type === "checkout.completed" && explicitlyUnpaid) {
      return { status: "ignored", reason: "Checkout completed without a payment (no_payment_required)." };
    }

    // The provider closed the session without payment. Keep the record; never
    // cancel a charge the customer may already have made.
    if (event.type === "checkout.expired") {
      if (!checkoutId) return { status: "ignored", reason: "Expired checkout event has no checkout_id." };
      const [expiredRow] = await db
        .select()
        .from(checkoutSessions)
        .where(eq(checkoutSessions.bachsCheckoutId, checkoutId))
        .limit(1);
      if (!expiredRow) return { status: "ignored", reason: "Unknown checkout." };
      setMeta({ userId: expiredRow.userId });
      await db.transaction(async (tx) => {
        await tx
          .update(checkoutSessions)
          .set({ status: "expired", providerStatus: "expired", lastCheckedAt: new Date() })
          .where(
            and(
              eq(checkoutSessions.id, expiredRow.id),
              inArray(checkoutSessions.status, ["created", "initiated", "pending", "processing", "requires_action"])
            )
          );
        await recordPaymentHistory(tx, {
          entityType: "checkout",
          entityId: expiredRow.id,
          userId: expiredRow.userId,
          fromState: expiredRow.status,
          toState: "expired",
          source: "webhook",
          reason: "Bachs reported the checkout session expired.",
          providerEventId: event.id,
          dedupeKey: `checkout:${expiredRow.id}:expired:${event.id}`,
        });
      });
      return { status: "processed", reason: "Checkout session expired." };
    }

    const claimsSuccess =
      event.type.endsWith(".succeeded") ||
      event.type.endsWith(".completed") ||
      event.type.endsWith(".paid") ||
      parsed.data.status === "succeeded";

    // Ask Bachs what really happened before any entitlement is granted. A
    // webhook body alone is not proof of payment.
    let verification: VerificationResult | null = null;
    if (claimsSuccess && !explicitlyUnpaid && checkoutId && isBachsConfigured()) {
      const [expected] = await db
        .select()
        .from(checkoutSessions)
        .where(eq(checkoutSessions.bachsCheckoutId, checkoutId))
        .limit(1);
      if (expected && (expected.kind === "topup" || expected.kind === "plan_period")) {
        verification = await verifyCheckoutPayment(checkoutId, {
          amountCents: expected.amountCents ?? 0,
          currency: expected.currency,
          userId: expected.userId,
          kind: expected.kind as "topup" | "plan_period",
          planSlug: expected.planSlug,
        });
        // Not confirmed yet, or the API is down: let Bachs retry the delivery.
        if (!verification.ok && (verification.reason === "not_paid" || verification.reason === "unavailable")) {
          throw new Error(
            `Bachs has not confirmed payment for checkout ${checkoutId} (${verification.reason}); the event will be retried.`
          );
        }
      }
    }

    /**
     * Rejects a payment that cannot be verified. Grants nothing.
     * Fail closed whenever verification was attempted, or a stored checkout
     * row exists (the designed checkout flow). The one exception: a top-up
     * event with no checkout session at all (direct product payment) may
     * proceed only when the signed body binds the exact pack amount/currency.
     */
    async function blockUnverifiedPayment(
      tx: PlanTransaction,
      checkoutRow: typeof checkoutSessions.$inferSelect | undefined,
      bodyMatchesExpectation = false
    ) {
      if (verification?.ok) return false;
      if (!verification && !checkoutRow && bodyMatchesExpectation) return false;
      const reason = verification?.reason ?? "unverified";
      const detail = verification?.detail ?? "No provider verification was produced for this payment.";
      if (checkoutRow) {
        await tx
          .update(checkoutSessions)
          .set({
            status: "requires_review",
            providerStatus: verification?.snapshot?.providerStatus ?? null,
            paymentStatus: verification?.snapshot?.paymentStatus ?? null,
            lastCheckedAt: new Date(),
            failureCode: reason,
            failureMessage: detail,
          })
          .where(eq(checkoutSessions.id, checkoutRow.id));
        await recordPaymentHistory(tx, {
          entityType: "checkout",
          entityId: checkoutRow.id,
          userId: checkoutRow.userId,
          fromState: checkoutRow.status,
          toState: "requires_review",
          source: "verification",
          reason: `Verification failed: ${reason}. ${detail}`.trim(),
          providerEventId: event.id,
          dedupeKey: `checkout:${checkoutRow.id}:review:${event.id}`,
        });
      }
      console.error("[billing] Payment blocked by verification", {
        eventId: event.id,
        checkoutId,
        paymentId,
        reason,
        detail,
      });
      return true;
    }

    const outcome = await db.transaction(async (tx) => {
      const userId = await resolveUserIdFromIdentifiers(tx, {
        metadataUserId: parsed.data.metadata?.user_id,
        customerId,
        subscriptionId,
        checkoutId,
      });
      if (!userId) return { status: "ignored" as const, reason: "No matching user found.", postEffects: [] as (() => Promise<void>)[] };
      setMeta({ userId });
      await lockUserBilling(tx, userId);

      if (customerId) {
        await upsertBillingCustomer(tx, userId, customerId, parsed.data.customer?.email, parsed.data.customer?.name);
      }

      const [cs] = checkoutId
        ? await tx.select().from(checkoutSessions).where(eq(checkoutSessions.bachsCheckoutId, checkoutId)).limit(1)
        : [];
      const resolvedProductId = parsed.data.product_id ?? cs?.bachsProductId;
      const resolvedProd = resolveBachsProduct(resolvedProductId);
      const isTopup =
        parsed.data.metadata?.kind === "topup" ||
        cs?.kind === "topup" ||
        resolvedProd?.kind === "topup";

      // Which pack this payment bought, resolved from server-side signals only:
      // the Bachs product id first, then the checkout metadata we wrote when the
      // session was created, then the granted credit count. An unrecognised
      // payload falls back to Boost rather than granting nothing for a payment
      // that genuinely succeeded.
      const meta = parsed.data.metadata;
      const metaCredits = meta?.credits == null || Number.isNaN(Number(meta.credits)) ? null : Number(meta.credits);
      const topupPack = isTopup
        ? resolveTopupPackFrom({
            productId: resolvedProductId,
            packSlug: typeof meta?.pack === "string" ? meta.pack : null,
            credits: metaCredits,
          })
        : null;

      const amountCents = parseCents(parsed.data.amount, topupPack?.priceCents ?? 0);
      // The granted size for this payment. Zero only on the subscription
      // branch, which never reads it.
      const topupCredits = topupPack?.credits ?? 0;
      const currency = (parsed.data.currency || "USD").toUpperCase();
      const amountLabel = formatUsdCents(amountCents, { showZeroDecimals: amountCents % 100 === 0 });
      const postEffects: (() => Promise<void>)[] = [];

      const isRefund =
        event.type.includes("refund") ||
        parsed.data.status === "refunded" ||
        parsed.data.status === "partially_refunded" ||
        parsed.data.status === "auto_refunded";
      const isChargeback =
        event.type.includes("dispute") ||
        event.type.includes("chargeback") ||
        parsed.data.status === "disputed";
      const isUnderpaid = event.type.endsWith(".underpaid");
      const isFailed = event.type.endsWith(".failed") || isUnderpaid || parsed.data.status === "failed";
      const isSucceeded =
        !isRefund &&
        !isChargeback &&
        !isFailed &&
        !explicitlyUnpaid &&
        (event.type.endsWith(".succeeded") ||
          event.type.endsWith(".completed") ||
          event.type.endsWith(".paid") ||
          parsed.data.status === "succeeded");

      if (isRefund) {
        await tx
          .insert(paymentTransactions)
          .values({
            userId,
            bachsPaymentId: paymentId,
            bachsCheckoutId: checkoutId,
            kind: "refund",
            status: parsed.data.status === "partially_refunded" ? "partially_refunded" : "refunded",
            amountCents,
            currency,
            refundedAt: eventDate,
          })
          .onConflictDoUpdate({
            target: paymentTransactions.bachsPaymentId,
            set: {
              status: parsed.data.status === "partially_refunded" ? "partially_refunded" : "refunded",
              refundedAt: eventDate,
              updatedAt: new Date(),
            },
          });

        // Refund of a top-up pack: full refunds claw back every unconsumed
        // credit; partial refunds claw back the refunded share.
        const isPartialRefund = parsed.data.status === "partially_refunded";
        const [topup] = await tx
          .select()
          .from(topupPurchases)
          .where(eq(topupPurchases.bachsPaymentId, paymentId))
          .limit(1);
        if (topup && topup.status !== "refunded") {
          let clawback = 0;
          if (!isPartialRefund) {
            clawback = topup.creditsRemaining;
            await tx
              .update(topupPurchases)
              .set({ status: "refunded", creditsRemaining: 0 })
              .where(eq(topupPurchases.id, topup.id));
          } else if (topup.amountCents > 0 && amountCents > 0) {
            const fraction = Math.min(1, amountCents / topup.amountCents);
            clawback = Math.min(
              topup.creditsRemaining,
              Math.ceil(topup.creditsGranted * fraction)
            );
            if (clawback > 0) {
              const remaining = topup.creditsRemaining - clawback;
              await tx
                .update(topupPurchases)
                .set({ creditsRemaining: remaining, status: remaining === 0 ? "depleted" : topup.status })
                .where(eq(topupPurchases.id, topup.id));
            }
          }
          if (clawback > 0) {
            const [bal] = await tx.select().from(creditBalances).where(eq(creditBalances.userId, userId)).limit(1);
            const nextPurchased = Math.max(0, (bal?.purchasedCreditsRemaining ?? 0) - clawback);
            if (bal) {
              await tx
                .update(creditBalances)
                .set({ purchasedCreditsRemaining: nextPurchased })
                .where(eq(creditBalances.userId, userId));
            }
            const totalAfter =
              Math.max(0, bal?.monthlyCreditsRemaining ?? 0) +
              Math.max(0, bal?.trialCreditsRemaining ?? 0) +
              nextPurchased;
            await tx
              .insert(creditLedgerEntries)
              .values({
                userId,
                bucket: "topup",
                entryType: "refund",
                amount: -clawback,
                balanceAfter: totalAfter,
                topupId: topup.id,
                reason: `Top-up payment ${paymentId} refunded; revoked ${clawback} unconsumed credit(s).`,
                idempotencyKey: `topup-refund:${event.id}`,
              })
              .onConflictDoNothing();
          }
        }

        // Full refund of a prepaid period ends the paid entitlement now.
        if (!isPartialRefund) {
          const [cur] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
          if (cur && cur.bachsSubscriptionStatus === "prepaid" && cur.plan !== "free") {
            await tx
              .update(users)
              .set({
                plan: "free",
                subscriptionState: "expired",
                bachsCurrentPeriodEnd: eventDate,
                planUpdatedAt: new Date(),
              })
              .where(eq(users.id, userId));
            await pauseSchedulesAboveLimit(userId, PLAN_CATALOG.free.maxActiveSchedules, tx);
            await syncCreditBalanceInTx(tx, userId, eventDate);
            await tx.insert(subscriptionEntitlementHistory).values({
              userId,
              previousPlan: cur.plan,
              newPlan: "free",
              previousState: cur.subscriptionState,
              newState: "expired",
              source: "webhook",
              reason: `Prepaid plan refunded (payment ${paymentId}); entitlement revoked.`,
              metadata: { eventId: event.id, paymentId },
            });
          }
        }

        postEffects.push(async () => {
          await sendBillingEmailOnce({
            userId,
            dedupeKey: `email:refund:${event.id}`,
            event: {
              type: "refund_processed",
              amountLabel,
              description: topupPack
                ? `${topupPack.credits}-credit top-up pack`
                : "FlowMuse subscription charge",
            },
          });
        });
        return { status: "processed" as const, postEffects };
      }

      if (isChargeback) {
        await tx
          .insert(paymentTransactions)
          .values({
            userId,
            bachsPaymentId: paymentId,
            bachsCheckoutId: checkoutId,
            kind: "chargeback",
            status: "disputed",
            amountCents,
            currency,
            disputedAt: eventDate,
          })
          .onConflictDoUpdate({
            target: paymentTransactions.bachsPaymentId,
            set: { status: "disputed", disputedAt: eventDate, updatedAt: new Date() },
          });

        const [user] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
        if (user && !user.suspendedAt) {
          await tx
            .update(users)
            .set({
              subscriptionState: "suspended",
              suspendedAt: new Date(),
              suspendedReason: `Disputed payment / chargeback (${paymentId}).`,
              plan: "free",
              planUpdatedAt: new Date(),
            })
            .where(eq(users.id, userId));
          await pauseSchedulesAboveLimit(userId, 0, tx);
          await tx.insert(subscriptionEntitlementHistory).values({
            userId,
            previousPlan: user.plan,
            newPlan: "free",
            previousState: user.subscriptionState,
            newState: "suspended",
            source: "webhook",
            reason: `Chargeback/dispute received on payment ${paymentId}.`,
            metadata: { eventId: event.id, paymentId },
          });
        }
        return { status: "processed" as const, postEffects };
      }

      if (isFailed) {
        await tx
          .insert(paymentTransactions)
          .values({
            userId,
            bachsPaymentId: paymentId,
            bachsCheckoutId: checkoutId,
            kind: isTopup ? "topup" : "subscription",
            status: "failed",
            amountCents,
            currency,
            failureCode: isUnderpaid ? "underpaid" : parsed.data.failure_code ?? null,
            failureMessage: isUnderpaid
              ? "The amount collected was less than the amount due."
              : parsed.data.failure_message ?? "Payment failed.",
          })
          .onConflictDoNothing();

        if (cs) {
          await tx
            .update(checkoutSessions)
            .set({
              status: "failed",
              lastCheckedAt: new Date(),
              failureCode: isUnderpaid ? "underpaid" : parsed.data.failure_code ?? event.type,
              failureMessage: isUnderpaid
                ? "The amount collected was less than the amount due."
                : parsed.data.failure_message ?? "Payment failed.",
            })
            .where(and(eq(checkoutSessions.id, cs.id), eq(checkoutSessions.status, "created")));
          await recordPaymentHistory(tx, {
            entityType: "checkout",
            entityId: cs.id,
            userId,
            fromState: cs.status,
            toState: "failed",
            source: "webhook",
            reason: isUnderpaid ? "Underpaid payment." : "Provider reported a failed payment.",
            providerEventId: event.id,
            dedupeKey: `checkout:${cs.id}:failed:${event.id}`,
          });
        }
        return { status: "processed" as const, postEffects };
      }

      // One-time mobile money payment for one prepaid plan period.
      const prepaidPlanSlug = parsed.data.metadata?.plan_slug ?? cs?.planSlug ?? null;
      const isPlanPeriod =
        parsed.data.metadata?.kind === "plan_period" || cs?.kind === "plan_period";

      if (isSucceeded && isPlanPeriod) {
        if (await blockUnverifiedPayment(tx, cs)) {
          return { status: "processed" as const, reason: "Payment failed verification; no plan granted.", postEffects };
        }
        const planSlug =
          typeof prepaidPlanSlug === "string" && isPublicPlan(prepaidPlanSlug) ? prepaidPlanSlug : null;
        if (!planSlug) {
          return { status: "ignored" as const, reason: "Prepaid checkout has no valid plan.", postEffects };
        }
        if (cs && ["completed", "succeeded"].includes(cs.status)) {
          return { status: "processed" as const, postEffects };
        }

        const [alreadyRecorded] = await tx
          .select({ id: paymentTransactions.id })
          .from(paymentTransactions)
          .where(eq(paymentTransactions.bachsPaymentId, paymentId))
          .limit(1);
        if (alreadyRecorded) {
          return { status: "processed" as const, postEffects };
        }

        const [target] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
        if (!target || target.suspendedAt) {
          return { status: "ignored" as const, reason: "User missing or suspended.", postEffects };
        }

        const interval =
          parsed.data.metadata?.billing_interval === "yearly" || cs?.billingInterval === "yearly"
            ? "yearly"
            : "monthly";
        const months = PLAN_PERIOD_MONTHS[interval];
        // Mobile money cannot renew. A second payment for the same plan must add
        // to the paid period the customer already has, never throw days away.
        const extendsCurrentPeriod =
          target.bachsSubscriptionStatus === "prepaid" &&
          target.plan === planSlug &&
          target.billingInterval === interval &&
          target.bachsCurrentPeriodEnd !== null &&
          target.bachsCurrentPeriodEnd.getTime() > eventDate.getTime();
        const periodStart = extendsCurrentPeriod ? target.bachsCurrentPeriodEnd! : eventDate;
        const periodEnd = addUtcMonths(periodStart, months);
        const planName = PLAN_CATALOG[planSlug].name;
        // checkout.completed can carry no amount. Fall back to the saved session
        // amount, then to the catalog price.
        const paidCents =
          amountCents > 0
            ? amountCents
            : cs?.amountCents ??
              (interval === "yearly"
                ? PLAN_CATALOG[planSlug].annualTotalCents
                : PLAN_CATALOG[planSlug].monthlyPriceCents);

        await tx
          .update(users)
          .set({
            plan: planSlug,
            subscriptionState: "active",
            billingInterval: interval,
            bachsCurrentPeriodStart: periodStart,
            bachsCurrentPeriodEnd: periodEnd,
            // No card on file. Access ends when the paid period ends. Clear any
            // old card subscription so it cannot renew or shadow this period.
            bachsSubscriptionId: null,
            bachsProductId: null,
            bachsCancelAtPeriodEnd: true,
            bachsSubscriptionStatus: "prepaid",
            pastDueSince: null,
            gracePeriodEndsAt: null,
            planUpdatedAt: eventDate,
          })
          .where(eq(users.id, userId));

        await tx.insert(paymentTransactions).values({
          userId,
          bachsPaymentId: paymentId,
          bachsCheckoutId: checkoutId,
          kind: "prepaid",
          status: "succeeded",
          amountCents: paidCents,
          currency,
          billingReason: "prepaid_plan",
          paidAt: eventDate,
          metadata: { plan_slug: planSlug, billing_interval: interval, months },
        });

        if (cs) {
          await tx
            .update(checkoutSessions)
            .set({
              status: "succeeded",
              completedAt: new Date(),
              lastCheckedAt: new Date(),
              ...(verification?.ok
                ? {
                    providerStatus: verification.snapshot.providerStatus,
                    paymentStatus: verification.snapshot.paymentStatus,
                  }
                : {}),
            })
            .where(eq(checkoutSessions.id, cs.id));
          await recordPaymentHistory(tx, {
            entityType: "checkout",
            entityId: cs.id,
            userId,
            fromState: cs.status,
            toState: "succeeded",
            source: verification?.ok ? "verification" : "webhook",
            reason: `Prepaid ${interval} ${planSlug} period fulfilled.`,
            providerEventId: event.id,
            dedupeKey: `checkout:${cs.id}:succeeded:${paymentId}`,
            metadata: { paymentId, amountCents: paidCents, currency },
          });
        }

        await syncCreditBalanceInTx(tx, userId, eventDate);
        await pauseSchedulesAboveLimit(userId, PLAN_CATALOG[planSlug].maxActiveSchedules, tx);

        await tx.insert(subscriptionEntitlementHistory).values({
          userId,
          previousPlan: target.plan,
          newPlan: planSlug,
          previousState: target.subscriptionState,
          newState: "active",
          source: "checkout",
          reason: `Prepaid ${interval} ${planName} period paid with mobile money (${months} month${months === 1 ? "" : "s"}).`,
          metadata: { eventId: event.id, paymentId, checkoutId },
        });

        postEffects.push(async () => {
          await createInAppBillingNotice({
            userId,
            kind: "billing_payment_received",
            dedupeKey: `billing:${event.id}`,
            title: `${planName} is active`,
            body: `Mobile money payment of ${formatMoney(paidCents, currency)} received. Your plan is paid until ${periodEnd.toISOString().slice(0, 10)}.`,
          });
          await sendBillingEmailOnce({
            userId,
            dedupeKey: `email:prepaid:${paymentId}`,
            event: { type: "payment_successful", amountLabel: formatMoney(paidCents, currency), planName, periodEnd },
          });
        });

        return { status: "processed" as const, postEffects };
      }

      if (isSucceeded && isTopup) {
        // Every configured pack price is legitimate, so this is set membership
        // rather than an equality check against a single price. Currency stays
        // USD because every pack is priced in USD.
        if (
          await blockUnverifiedPayment(
            tx,
            cs,
            topupPriceCentsSet().has(amountCents) && currency === "USD"
          )
        ) {
          return { status: "processed" as const, reason: "Payment failed verification; no credits granted.", postEffects };
        }
        // Single-use per checkout (mirror the prepaid guard): reconcile recovery
        // and the genuine webhook can both arrive for one paid checkout, and
        // their payment identifiers may differ. Grant only once per checkout.
        if (cs && ["completed", "succeeded"].includes(cs.status)) {
          return { status: "processed" as const, postEffects };
        }
        if (checkoutId) {
          const [existingTopup] = await tx
            .select({ id: topupPurchases.id })
            .from(topupPurchases)
            .where(eq(topupPurchases.bachsCheckoutId, checkoutId))
            .limit(1);
          if (existingTopup) return { status: "processed" as const, postEffects };
        }
        const [priorTx] = await tx
          .select({ status: paymentTransactions.status })
          .from(paymentTransactions)
          .where(eq(paymentTransactions.bachsPaymentId, paymentId))
          .limit(1);
        if (priorTx && ["refunded", "partially_refunded", "disputed"].includes(priorTx.status)) {
          return { status: "processed" as const, reason: "Payment was refunded; no credits granted.", postEffects };
        }
        const [txRow] = await tx
          .insert(paymentTransactions)
          .values({
            userId,
            bachsPaymentId: paymentId,
            bachsCheckoutId: checkoutId,
            kind: "topup",
            status: "succeeded",
            amountCents,
            currency,
            billingReason: "topup_purchase",
            paidAt: eventDate,
          })
          .onConflictDoUpdate({
            target: paymentTransactions.bachsPaymentId,
            set: { status: "succeeded", paidAt: eventDate, updatedAt: new Date() },
          })
          .returning();

        if (cs) {
          await tx
            .update(checkoutSessions)
            .set({
              status: "succeeded",
              completedAt: new Date(),
              lastCheckedAt: new Date(),
              ...(verification?.ok
                ? {
                    providerStatus: verification.snapshot.providerStatus,
                    paymentStatus: verification.snapshot.paymentStatus,
                  }
                : {}),
            })
            .where(eq(checkoutSessions.id, cs.id));
          await recordPaymentHistory(tx, {
            entityType: "checkout",
            entityId: cs.id,
            userId,
            fromState: cs.status,
            toState: "succeeded",
            source: verification?.ok ? "verification" : "webhook",
            reason: "Top-up payment fulfilled.",
            providerEventId: event.id,
            dedupeKey: `checkout:${cs.id}:succeeded:${paymentId}`,
            metadata: { paymentId, amountCents, currency },
          });
        }

        const grant = await grantTopupCreditsInTx(tx, {
          userId,
          paymentTransactionId: txRow.id,
          bachsPaymentId: paymentId,
          bachsCheckoutId: checkoutId,
          credits: topupCredits,
          amountCents,
          currency,
          now: eventDate,
        });

        if (grant.granted && grant.expiresAt) {
          const expiresAt = grant.expiresAt;
          postEffects.push(async () => {
            await createInAppBillingNotice({
              userId,
              kind: "billing_payment_received",
              dedupeKey: `topup-notice:${paymentId}`,
              title: `${topupCredits} search credits added`,
              body: `Your ${amountLabel} top-up succeeded. Credits are ready and expire in ${TOPUP_EXPIRY_MONTHS} months.`,
            });
            await sendBillingEmailOnce({
              userId,
              dedupeKey: `email:topup:${paymentId}`,
              event: {
                type: "topup_purchased",
                credits: topupCredits,
                amountLabel,
                expiresAt,
              },
            });
          });
        }

        return { status: "processed" as const, postEffects };
      }

      if (isSucceeded) {
        await tx
          .insert(paymentTransactions)
          .values({
            userId,
            bachsPaymentId: paymentId,
            bachsCheckoutId: checkoutId,
            kind: "subscription",
            status: "succeeded",
            amountCents,
            currency,
            billingReason: parsed.data.billing_reason ?? "subscription_create",
            paidAt: eventDate,
          })
          .onConflictDoNothing();
      }

      return { status: "processed" as const, postEffects };
    });

    for (const fn of outcome.postEffects) await fn().catch((e) => console.error("[billing] post-effect error:", e));
    return { status: outcome.status, reason: "reason" in outcome ? outcome.reason : undefined };
  }

  return { status: "ignored", reason: `Unhandled Bachs event type ${event.type}.` };
}

/**
 * Reconciles a single user's local subscription state with authoritative Bachs API records.
 * Safely preserves existing verified state if Bachs is temporarily unreachable.
 */
export async function reconcileUserSubscription(
  userId: number,
  actor?: { source: "reconciliation" | "admin"; adminUserId?: number }
): Promise<{
  ok: boolean;
  changed: boolean;
  message: string;
}> {
  if (!isBachsConfigured()) {
    return { ok: false, changed: false, message: "Bachs is not configured on this server." };
  }

  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) return { ok: false, changed: false, message: "User not found." };
  if (!user.bachsSubscriptionId && !user.bachsCustomerId) {
    return { ok: true, changed: false, message: "No Bachs billing account linked." };
  }

  const fetchStartedAt = new Date();
  let remoteSub;
  try {
    const bachs = getBachs();
    if (user.bachsSubscriptionId) {
      remoteSub = await bachs.subscriptions.get(user.bachsSubscriptionId);
    } else if (user.bachsCustomerId) {
      const list = await bachs.subscriptions.list({ customer_id: user.bachsCustomerId, limit: 10 });
      remoteSub =
        list.items.find((s) => ["active", "trialing", "past_due", "unpaid"].includes(s.status)) ??
        list.items[0];
    }
  } catch (err) {
    console.warn("[billing] Reconciliation could not reach Bachs:", (err as Error).message);
    return {
      ok: false,
      changed: false,
      message: "Bachs is temporarily unavailable; keeping last verified subscription state.",
    };
  }

  if (!remoteSub) {
    return { ok: true, changed: false, message: "No Bachs subscription found for customer." };
  }

  return db.transaction(async (tx) => {
    await lockUserBilling(tx, userId);
    const [fresh] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!fresh) return { ok: false, changed: false, message: "User not found." };
    // A webhook applied after our fetch started is newer than the snapshot:
    // never resurrect state it already superseded (or poison its stale check).
    if (fresh.bachsSubscriptionUpdatedAt && fresh.bachsSubscriptionUpdatedAt.getTime() > fetchStartedAt.getTime()) {
      return { ok: true, changed: false, message: "A newer billing update was already applied." };
    }

    const cancelAtPeriodEnd = remoteSub.cancel_at_period_end ?? false;
    const nextState = mapProviderStatusToState(remoteSub.status, cancelAtPeriodEnd);
    const entitled = isEntitledProviderStatus(nextState);
    const periodEnd = parseDateSafe(remoteSub.current_period_end);
    const periodStart = parseDateSafe(remoteSub.current_period_start) ?? fresh.bachsCurrentPeriodStart;

    // Determine plan from current productId or existing subscription record
    const [subRow] = await tx
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.bachsSubscriptionId, remoteSub.id))
      .limit(1);
    const resolvedFromProduct = fresh.bachsProductId ? resolveBachsProduct(fresh.bachsProductId) : null;
    const planSlug: Plan = entitled
      ? ((subRow?.planSlug as Plan) ||
          (resolvedFromProduct?.kind === "subscription" ? resolvedFromProduct.plan : fresh.plan))
      : "free";

    const changed =
      fresh.plan !== planSlug ||
      fresh.subscriptionState !== nextState ||
      fresh.bachsCancelAtPeriodEnd !== cancelAtPeriodEnd;

    await tx
      .update(users)
      .set({
        plan: planSlug,
        subscriptionState: fresh.suspendedAt ? "suspended" : nextState,
        bachsSubscriptionId: remoteSub.id,
        bachsSubscriptionStatus: remoteSub.status,
        bachsCancelAtPeriodEnd: cancelAtPeriodEnd,
        bachsCurrentPeriodStart: periodStart,
        bachsCurrentPeriodEnd: periodEnd,
        bachsSubscriptionUpdatedAt: fetchStartedAt,
        ...(nextState === "active" || nextState === "canceling"
          ? { pastDueSince: null, gracePeriodEndsAt: null }
          : {}),
      })
      .where(eq(users.id, userId));

    if (subRow) {
      await tx
        .update(subscriptions)
        .set({
          status: nextState,
          providerStatus: remoteSub.status,
          cancelAtPeriodEnd,
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
          ...(nextState === "active" || nextState === "canceling"
            ? { pastDueSince: null, gracePeriodEndsAt: null, dunningStage: 0 }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(subscriptions.id, subRow.id));
    }

    if (changed) {
      await syncCreditBalanceInTx(tx, userId, new Date());
      await pauseSchedulesAboveLimit(userId, PLAN_CATALOG[planSlug].maxActiveSchedules, tx);
      await tx.insert(subscriptionEntitlementHistory).values({
        userId,
        previousPlan: fresh.plan,
        newPlan: planSlug,
        previousState: fresh.subscriptionState,
        newState: nextState,
        source: actor?.source ?? "reconciliation",
        actorUserId: actor?.adminUserId ?? null,
        reason: `Reconciled subscription ${remoteSub.id} with Bachs (status=${remoteSub.status}, cancelAtPeriodEnd=${cancelAtPeriodEnd}).`,
      });
    }

    return {
      ok: true,
      changed,
      message: changed
        ? `Reconciled subscription state to ${nextState} (${planSlug}).`
        : "Local subscription state already matches Bachs.",
    };
  });
}

/**
 * Cancels a customer's Bachs subscription (period-end or immediate) safely with idempotency.
 */
export async function cancelCustomerSubscription(params: {
  userId: number;
  immediate: boolean;
  reason?: string;
  attemptKey: string;
}) {
  const [user] = await db.select().from(users).where(eq(users.id, params.userId)).limit(1);
  if (!user) throw new Error("Account not found.");

  const subscriptionId = user.bachsSubscriptionId;
  const status = user.bachsSubscriptionStatus ?? "";
  if (!subscriptionId || !["active", "trialing", "past_due", "unpaid"].includes(status)) {
    throw new Error("There is no active subscription to cancel.");
  }

  if (!params.immediate && user.bachsCancelAtPeriodEnd) {
    return {
      cancelAtPeriodEnd: true,
      immediate: false,
      alreadyScheduled: true,
      periodEnd: user.bachsCurrentPeriodEnd?.toISOString() ?? null,
    };
  }

  const cancelAtPeriodEnd = !params.immediate;
  const subscription = await getBachs().subscriptions.cancel(
    subscriptionId,
    {
      cancel_at_period_end: cancelAtPeriodEnd,
      reason: params.reason || (params.immediate ? "customer_requested_immediate_cancel" : "customer_requested_cancel_at_period_end"),
    },
    { idempotencyKey: `cancel-${params.immediate ? "now" : "period-end"}-${subscriptionId}-${params.attemptKey}` }
  );

  const now = new Date();
  const periodEnd = parseDateSafe(subscription.current_period_end) ?? user.bachsCurrentPeriodEnd;
  const nextState: SubscriptionState = params.immediate
    ? "canceled"
    : mapProviderStatusToState(subscription.status ?? status, true);

  await db.transaction(async (tx) => {
    await lockUserBilling(tx, params.userId);
    const prevPlan = user.plan;
    const prevState = user.subscriptionState;
    const nextPlan: Plan = params.immediate ? "free" : prevPlan;

    await tx
      .update(users)
      .set({
        plan: nextPlan,
        subscriptionState: nextState,
        bachsCancelAtPeriodEnd: subscription.cancel_at_period_end ?? cancelAtPeriodEnd,
        bachsSubscriptionStatus: subscription.status ?? (params.immediate ? "canceled" : user.bachsSubscriptionStatus),
        ...(periodEnd ? { bachsCurrentPeriodEnd: periodEnd } : {}),
        ...(params.immediate ? { billingInterval: null } : {}),
        bachsSubscriptionUpdatedAt: now,
        planUpdatedAt: now,
      })
      .where(eq(users.id, params.userId));

    await tx
      .update(subscriptions)
      .set({
        status: nextState,
        providerStatus: subscription.status ?? (params.immediate ? "canceled" : status),
        cancelAtPeriodEnd: subscription.cancel_at_period_end ?? cancelAtPeriodEnd,
        ...(params.immediate ? { canceledAt: now } : {}),
        cancelReason: params.reason || null,
        updatedAt: now,
      })
      .where(eq(subscriptions.bachsSubscriptionId, subscriptionId));

    if (params.immediate) {
      await syncCreditBalanceInTx(tx, params.userId, now);
      await pauseSchedulesAboveLimit(params.userId, 0, tx);
    }

    await tx.insert(subscriptionEntitlementHistory).values({
      userId: params.userId,
      previousPlan: prevPlan,
      newPlan: nextPlan,
      previousState: prevState,
      newState: nextState,
      source: "checkout",
      reason: params.immediate
        ? "Customer canceled subscription immediately."
        : "Customer scheduled cancellation at end of billing period.",
    });
  });

  await sendBillingEmailOnce({
    userId: params.userId,
    dedupeKey: `email:user-cancel:${subscriptionId}:${params.immediate ? "now" : "end"}:${params.attemptKey}`,
    event: {
      type: "cancellation_confirmed",
      planName: PLAN_CATALOG[user.plan].name,
      immediate: params.immediate,
      periodEnd,
    },
  }).catch((e) => console.warn("[billing] cancel email failed:", e));

  return {
    cancelAtPeriodEnd: subscription.cancel_at_period_end ?? cancelAtPeriodEnd,
    immediate: params.immediate,
    alreadyScheduled: false,
    periodEnd: periodEnd?.toISOString() ?? null,
  };
}

/**
 * Processes scheduled dunning notifications (Day 4 reminder) and post-grace downgrades (Day 10+)
 * after verifying with Bachs when configured.
 */
export async function runDunningSweep(now = new Date()) {
  const overdueSubs = await db
    .select()
    .from(subscriptions)
    .where(
      and(
        inArray(subscriptions.status, ["past_due", "payment_failed"]),
        isNotNull(subscriptions.pastDueSince)
      )
    )
    .limit(200);

  let remindersSent = 0;
  let downgraded = 0;

  for (const sub of overdueSubs) {
    if (!sub.pastDueSince) continue;
    const daysPastDue = (now.getTime() - sub.pastDueSince.getTime()) / 86_400_000;

    if (daysPastDue >= DUNNING_POLICY.gracePeriodDays) {
      // Reconcile with Bachs first if configured to ensure we never downgrade an actually paid sub
      const reconciled = await reconcileUserSubscription(sub.userId, { source: "reconciliation" });
      if (reconciled.changed) {
        const [updated] = await db.select().from(subscriptions).where(eq(subscriptions.id, sub.id)).limit(1);
        if (updated && (updated.status === "active" || updated.status === "canceling")) continue;
      }

      await db.transaction(async (tx) => {
        await lockUserBilling(tx, sub.userId);
        const [u] = await tx.select().from(users).where(eq(users.id, sub.userId)).limit(1);
        if (!u || !["past_due", "payment_failed"].includes(u.subscriptionState)) return;

        await tx
          .update(users)
          .set({
            plan: "free",
            subscriptionState: "expired",
            planUpdatedAt: now,
          })
          .where(eq(users.id, sub.userId));
        await tx
          .update(subscriptions)
          .set({ status: "expired", updatedAt: now })
          .where(eq(subscriptions.id, sub.id));
        await syncCreditBalanceInTx(tx, sub.userId, now);
        await pauseSchedulesAboveLimit(sub.userId, 0, tx);
        await tx.insert(subscriptionEntitlementHistory).values({
          userId: sub.userId,
          previousPlan: u.plan,
          newPlan: "free",
          previousState: u.subscriptionState,
          newState: "expired",
          source: "dunning",
          reason: `Grace period (${DUNNING_POLICY.gracePeriodDays} days) elapsed without recovered payment.`,
        });
      });
      await sendBillingEmailOnce({
        userId: sub.userId,
        dedupeKey: `email:dunning-expired:${sub.id}`,
        event: {
          type: "subscription_expired",
          planName: PLAN_CATALOG[(sub.planSlug as Plan) || "starter"].name,
        },
      }).catch(() => {});
      downgraded++;
      continue;
    }

    if (daysPastDue >= DUNNING_POLICY.reminderDays && sub.dunningStage < 1) {
      const restrictDate = new Date(
        sub.pastDueSince.getTime() + DUNNING_POLICY.restrictPaidFeaturesDays * 86_400_000
      );
      await sendBillingEmailOnce({
        userId: sub.userId,
        dedupeKey: `email:dunning-day4:${sub.id}:${sub.pastDueSince.toISOString().slice(0, 10)}`,
        event: {
          type: "payment_recovery_reminder",
          planName: PLAN_CATALOG[(sub.planSlug as Plan) || "starter"].name,
          daysPastDue: Math.floor(daysPastDue),
          restrictDate,
        },
      }).catch(() => {});
      await db
        .update(subscriptions)
        .set({ dunningStage: 1, lastDunningSentAt: now })
        .where(eq(subscriptions.id, sub.id));
      remindersSent++;
    }
  }

  return { checked: overdueSubs.length, remindersSent, downgraded };
}

export async function getUserBillingHistory(userId: number) {
  const [payments, topups, ledger, history] = await Promise.all([
    db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.userId, userId))
      .orderBy(desc(paymentTransactions.createdAt))
      .limit(30),
    db
      .select()
      .from(topupPurchases)
      .where(eq(topupPurchases.userId, userId))
      .orderBy(desc(topupPurchases.purchasedAt))
      .limit(20),
    db
      .select()
      .from(creditLedgerEntries)
      .where(eq(creditLedgerEntries.userId, userId))
      .orderBy(desc(creditLedgerEntries.createdAt))
      .limit(30),
    db
      .select()
      .from(subscriptionEntitlementHistory)
      .where(eq(subscriptionEntitlementHistory.userId, userId))
      .orderBy(desc(subscriptionEntitlementHistory.createdAt))
      .limit(20),
  ]);
  return { payments, topups, ledger, history };
}

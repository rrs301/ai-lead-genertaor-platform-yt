import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, users } from "@/db";
import { getDbUser } from "@/lib/businesses";
import { getBachs, isSameOriginRequest } from "@/lib/billing/bachs";

/** Statuses where the customer still has (or owes) paid access. */
const CANCELLABLE = ["active", "trialing", "past_due"];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }
  const user = await getDbUser();
  if (!user) return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });

  const subscriptionId = user.bachsSubscriptionId;
  const status = user.bachsSubscriptionStatus ?? "";
  if (!subscriptionId || !CANCELLABLE.includes(status)) {
    return NextResponse.json({ error: "There is no active subscription to cancel." }, { status: 409 });
  }
  if (user.bachsCancelAtPeriodEnd) {
    return NextResponse.json({ cancelAtPeriodEnd: true, alreadyScheduled: true });
  }

  // One key per cancellation attempt: a double-click or transport retry reuses the
  // key the browser sent, while a later attempt (after resuming in the portal) sends
  // a fresh one, so Bachs does not mistake it for the earlier request.
  const attemptKey = request.headers.get("idempotency-key");
  if (!attemptKey || !UUID_RE.test(attemptKey)) {
    return NextResponse.json({ error: "Refresh and try cancelling again." }, { status: 400 });
  }

  try {
    const subscription = await getBachs().subscriptions.cancel(
      subscriptionId,
      { cancel_at_period_end: true, reason: "customer_requested_cancel_at_period_end" },
      { idempotencyKey: `cancel-at-period-end-${subscriptionId}-${attemptKey}` }
    );

    const periodEnd = subscription.current_period_end ? new Date(subscription.current_period_end) : null;

    await db
      .update(users)
      .set({
        bachsCancelAtPeriodEnd: subscription.cancel_at_period_end ?? true,
        bachsSubscriptionStatus: subscription.status ?? user.bachsSubscriptionStatus,
        ...(periodEnd && Number.isFinite(periodEnd.getTime())
          ? { bachsCurrentPeriodEnd: periodEnd }
          : {}),
        // Marks this write as newer than any webhook already in flight, so the
        // Bachs confirmation event (created after this call) is the one that lands.
        bachsSubscriptionUpdatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    return NextResponse.json({
      cancelAtPeriodEnd: true,
      periodEnd: periodEnd && Number.isFinite(periodEnd.getTime()) ? periodEnd.toISOString() : null,
    });
  } catch (error) {
    console.error("[billing] Cancel at period end failed", error);
    return NextResponse.json(
      { error: "Could not schedule the cancellation. Please try again, or cancel from Manage billing." },
      { status: 502 }
    );
  }
}

import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { checkoutSessions, db } from "@/db";
import { getDbUser } from "@/lib/businesses";
import { isSameOriginRequest } from "@/lib/billing/bachs";
import { describePaymentState, type PaymentState } from "@/lib/billing/payment-state";
import { checkCheckout, getRecentCheckouts, OPEN_CHECKOUT_STATES } from "@/lib/billing/reconcile-pending";

export const dynamic = "force-dynamic";

/**
 * Returns the real status of the signed-in user's checkout. The browser never
 * decides this: we ask the provider, then apply the result through the verified
 * fulfilment path. Every lookup is scoped to the caller's own rows.
 */
export async function GET(request: Request) {
  const user = await getDbUser();
  if (!user) return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });

  const url = new URL(request.url);
  const checkoutId = url.searchParams.get("checkout")?.trim();

  if (checkoutId) {
    const [row] = await db
      .select()
      .from(checkoutSessions)
      .where(and(eq(checkoutSessions.bachsCheckoutId, checkoutId), eq(checkoutSessions.userId, user.id)))
      .limit(1);
    // Same answer for "not yours" and "does not exist": no information leak.
    if (!row) return NextResponse.json({ error: "Checkout not found." }, { status: 404 });

    const result = await checkCheckout(row);
    return NextResponse.json({
      checkoutId: result.checkoutId,
      status: result.state,
      message: result.message,
      changed: result.changed,
      recovered: result.recovered,
      plan: row.planSlug,
      cadence: row.billingInterval,
      amountCents: row.amountCents,
      currency: row.currency,
      failureMessage: row.failureMessage,
      createdAt: row.createdAt,
    });
  }

  const rows = await getRecentCheckouts(user.id, 5);
  return NextResponse.json({
    checkouts: rows.map((row) => ({
      checkoutId: row.bachsCheckoutId,
      status: row.status,
      message: describePaymentState(row.status as PaymentState),
      open: OPEN_CHECKOUT_STATES.includes(row.status as PaymentState),
      plan: row.planSlug,
      cadence: row.billingInterval,
      kind: row.kind,
      amountCents: row.amountCents,
      currency: row.currency,
      failureMessage: row.failureMessage,
      createdAt: row.createdAt,
    })),
  });
}

/** Accepts a same-origin "check now" POST; the body is not trusted. */
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }
  return GET(request);
}

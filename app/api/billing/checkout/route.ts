import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { checkoutSessions, db } from "@/db";
import { getDbUser } from "@/lib/businesses";
import {
  getAuthoritativePlanPrice,
  getBachs,
  getBachsProductIdForPlan,
  getBillingReturnUrls,
  isBachsConfigured,
  isBachsHostedUrl,
  isSameOriginRequest,
} from "@/lib/billing/bachs";
import { resolveUserEntitlements } from "@/lib/entitlements";
import { canManageWorkspaceBilling } from "@/lib/workspaces";

const requestSchema = z.object({
  plan: z.enum(["starter", "growth", "agency"]),
  cadence: z.enum(["monthly", "yearly"]),
});
const idempotencySchema = z.string().uuid();

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }
  const user = await getDbUser();
  if (!user) return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  if (!(await canManageWorkspaceBilling(user.id))) return NextResponse.json({ error: "Only the owner of the active workspace can manage billing." }, { status: 403 });

  const ent = await resolveUserEntitlements(user.id);
  if (ent.suspended) {
    return NextResponse.json({ error: "Your account is suspended. Contact support." }, { status: 403 });
  }

  const body = requestSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return NextResponse.json({ error: "Choose a valid plan and billing interval." }, { status: 400 });
  }

  const { plan, cadence } = body.data;
  const productId = getBachsProductIdForPlan(plan, cadence);
  if (!productId || !isBachsConfigured()) {
    return NextResponse.json(
      { error: `Bachs product for ${plan} (${cadence}) is not configured yet.` },
      { status: 503 }
    );
  }

  const suppliedKey = request.headers.get("idempotency-key");
  const parsedKey = idempotencySchema.safeParse(suppliedKey);
  if (!parsedKey.success) {
    return NextResponse.json({ error: "Refresh and try checkout again." }, { status: 400 });
  }

  const idempotencyKey = `checkout-${user.id}-${parsedKey.data}`;

  // Return existing session if client retried with same idempotency key
  const [existing] = await db
    .select()
    .from(checkoutSessions)
    .where(eq(checkoutSessions.idempotencyKey, idempotencyKey))
    .limit(1);
  if (existing?.bachsCheckoutId && isBachsConfigured()) {
    try {
      const remote = await getBachs().checkoutSessions.get(existing.bachsCheckoutId);
      const url = (remote as unknown as { checkout_url?: string }).checkout_url;
      if (url && isBachsHostedUrl(url, "checkout")) {
        return NextResponse.json({ checkoutUrl: url, reused: true });
      }
    } catch {
      // Fall through to re-create with same idempotencyKey
    }
  }

  try {
    const livePrice = await getAuthoritativePlanPrice(plan, cadence);
    const bachs = getBachs();
    const { successUrl, cancelUrl } = getBillingReturnUrls();
    const replacesSubId =
      user.bachsSubscriptionId &&
      ["active", "trialing", "past_due", "canceling"].includes(ent.subscriptionState)
        ? user.bachsSubscriptionId
        : undefined;

    const checkout = await bachs.checkoutSessions.create(
      {
        product_cart: [{ product_id: productId, quantity: 1 }],
        customer: user.bachsCustomerId
          ? { customer_id: user.bachsCustomerId }
          : { email: user.email, name: user.name?.trim() || user.email.split("@")[0] },
        billing_currency: livePrice.currency,
        metadata: {
          user_id: String(user.id),
          kind: "subscription",
          plan_slug: plan,
          billing_interval: cadence,
          ...(replacesSubId ? { replaces_subscription_id: replacesSubId } : {}),
        },
        ...(successUrl ? { success_url: successUrl } : {}),
        ...(cancelUrl ? { cancel_url: cancelUrl } : {}),
      },
      { idempotencyKey }
    );

    if (!isBachsHostedUrl(checkout.checkout_url, "checkout")) {
      console.error("[billing] Bachs returned an unexpected checkout host");
      return NextResponse.json({ error: "Could not open checkout right now." }, { status: 502 });
    }

    await db
      .insert(checkoutSessions)
      .values({
        userId: user.id,
        bachsCheckoutId: checkout.checkout_id,
        idempotencyKey,
        kind: "subscription",
        planSlug: plan,
        billingInterval: cadence,
        bachsProductId: productId,
        amountCents: livePrice.amountCents,
        currency: livePrice.currency,
        status: "created",
        replacesSubscriptionId: replacesSubId ?? null,
      })
      .onConflictDoNothing({ target: checkoutSessions.idempotencyKey });

    return NextResponse.json({
      checkoutUrl: checkout.checkout_url,
      amountCents: livePrice.amountCents,
      currency: livePrice.currency,
    });
  } catch (error) {
    console.error("[billing] Checkout creation failed", error);
    const code =
      (error as { code?: string; error_code?: string })?.code ??
      (error as { error_code?: string })?.error_code;
    const message = (error as { message?: string })?.message ?? "";
    // A plan checkout needs a card, because only a card can renew a
    // subscription. Say so plainly when Bachs has no card corridor enabled.
    if (
      code === "CHECKOUT_RESTRICTION_LEAVES_NO_PAYMENT_METHOD" ||
      code === "CHECKOUT_HAS_NO_PAYMENT_METHOD" ||
      /requires a card|no card could be saved/i.test(message)
    ) {
      return NextResponse.json(
        {
          error:
            "Card payments are not enabled on the Bachs account yet. Turn on card payments in Bachs, or pay with mobile money for one prepaid period.",
        },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: "Could not start checkout. Please try again." }, { status: 502 });
  }
}

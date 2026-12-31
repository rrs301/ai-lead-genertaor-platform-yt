import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { checkoutSessions, db } from "@/db";
import { getDbUser } from "@/lib/businesses";
import {
  getAuthoritativePlanPrice,
  getAuthoritativeTopupPrice,
  getBachs,
  getBachsProductIdForPlan,
  getBachsTopupProductId,
  getBillingReturnUrls,
  isBachsConfigured,
  isBachsHostedUrl,
  isSameOriginRequest,
  mobileMoneyCorridors,
} from "@/lib/billing/bachs";
import { resolveUserEntitlements } from "@/lib/entitlements";
import { canManageWorkspaceBilling } from "@/lib/workspaces";
import { enforceRateLimit } from "@/lib/rate-limit";
import { PLAN_PERIOD_MONTHS, getTopupPack, isTopupPackSlug, DEFAULT_TOPUP_PACK_SLUG } from "@/lib/plans-config";

const requestSchema = z.object({
  kind: z.enum(["plan", "topup"]).default("plan"),
  plan: z.enum(["starter", "growth", "agency"]).optional(),
  cadence: z.enum(["monthly", "yearly"]).optional(),
  pack: z.string().optional().default(DEFAULT_TOPUP_PACK_SLUG),
});
const idempotencySchema = z.string().uuid();

const ACTIVE_SUBSCRIPTION_STATES = ["active", "trialing", "past_due", "payment_failed", "canceling"];

/**
 * Starts a one-time mobile money payment for one prepaid plan period or one
 * credit top-up pack (Boost, Sprint or Scale). Bachs can renew only cards, so
 * these never become subscriptions.
 */
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }
  const user = await getDbUser();
  if (!user) return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  if (!(await canManageWorkspaceBilling(user.id))) {
    return NextResponse.json(
      { error: "Only the owner of the active workspace can manage billing." },
      { status: 403 }
    );
  }

  // Billing mutations spend money: cap them per workspace owner.
  const throttled = await enforceRateLimit("billing", request, [user.id]);
  if (throttled) return throttled;

  const ent = await resolveUserEntitlements(user.id);
  if (ent.suspended) {
    return NextResponse.json({ error: "Your account is suspended. Contact support." }, { status: 403 });
  }

  if (!isBachsConfigured()) {
    return NextResponse.json(
      { error: "Mobile money payments are not configured yet." },
      { status: 503 }
    );
  }

  const body = requestSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return NextResponse.json({ error: "Choose a valid payment." }, { status: 400 });
  }

  const isTopup = body.data.kind === "topup";
  const plan = body.data.plan;
  const cadence = body.data.cadence;
  // Reject rather than substitute: charging the wrong amount for the wrong
  // pack is worse than asking the customer to pick again.
  if (isTopup && !isTopupPackSlug(body.data.pack)) {
    return NextResponse.json({ error: "Choose a valid credit pack." }, { status: 400 });
  }
  const pack = getTopupPack(body.data.pack);

  if (!isTopup) {
    if (!plan || !cadence) {
      return NextResponse.json({ error: "Choose a valid plan and billing interval." }, { status: 400 });
    }
    // A card subscription renews on its own. A prepaid mobile money period on
    // top of it would charge the customer twice, so ask them to cancel first.
    if (user.bachsSubscriptionId && ACTIVE_SUBSCRIPTION_STATES.includes(ent.subscriptionState)) {
      return NextResponse.json(
        {
          error:
            "You already have a card subscription. Cancel it in Manage billing before you pay with mobile money.",
        },
        { status: 409 }
      );
    }
  }

  const suppliedKey = request.headers.get("idempotency-key");
  const parsedKey = idempotencySchema.safeParse(suppliedKey);
  if (!parsedKey.success) {
    return NextResponse.json({ error: "Refresh and try mobile money checkout again." }, { status: 400 });
  }

  const idempotencyKey = `mobile-money-${isTopup ? `${pack.slug}-` : ""}${user.id}-${parsedKey.data}`;

  const [existing] = await db
    .select()
    .from(checkoutSessions)
    .where(eq(checkoutSessions.idempotencyKey, idempotencyKey))
    .limit(1);
  if (existing?.bachsCheckoutId) {
    try {
      const remote = await getBachs().checkoutSessions.get(existing.bachsCheckoutId);
      const url = (remote as unknown as { checkout_url?: string }).checkout_url;
      if (url && isBachsHostedUrl(url, "checkout")) {
        return NextResponse.json({ checkoutUrl: url, reused: true });
      }
    } catch {
      // Fall through and create the session again with the same idempotency key.
    }
  }

  try {
    const livePrice = isTopup
      ? await getAuthoritativeTopupPrice(pack.slug)
      : await getAuthoritativePlanPrice(plan!, cadence!);
    const { successUrl, cancelUrl } = getBillingReturnUrls();
    const months = cadence ? PLAN_PERIOD_MONTHS[cadence] : 0;

    const metadata: Record<string, string> = isTopup
      ? {
          user_id: String(user.id),
          kind: "topup",
          pack: pack.slug,
          credits: String(pack.credits),
        }
      : {
          user_id: String(user.id),
          kind: "plan_period",
          plan_slug: plan!,
          billing_interval: cadence!,
          months: String(months),
        };

    const checkout = await getBachs().checkoutSessions.create(
      {
        // Raw price: a recurring product would make the checkout a card-only
        // subscription, which mobile money cannot pay.
        pricing: {
          currency: livePrice.currency,
          amount: (livePrice.amountCents / 100).toFixed(2),
        },
        customer: user.bachsCustomerId
          ? { customer_id: user.bachsCustomerId }
          : { email: user.email, name: user.name?.trim() || user.email.split("@")[0] },
        payment_method_types: mobileMoneyCorridors(),
        metadata,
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
        kind: isTopup ? "topup" : "plan_period",
        planSlug: isTopup ? null : plan,
        billingInterval: isTopup ? null : cadence,
        // Raw pricing has no product. Keep a real product ID when it exists so
        // the record still points at a product.
        bachsProductId: isTopup
          ? getBachsTopupProductId(pack.slug) ?? "topup_mobile_money"
          : getBachsProductIdForPlan(plan!, cadence!) ?? "plan_period",
        amountCents: livePrice.amountCents,
        currency: livePrice.currency,
        status: "created",
      })
      .onConflictDoNothing({ target: checkoutSessions.idempotencyKey });

    return NextResponse.json({
      checkoutUrl: checkout.checkout_url,
      amountCents: livePrice.amountCents,
      currency: livePrice.currency,
      ...(isTopup ? { pack: pack.slug, credits: pack.credits } : { months }),
    });
  } catch (error) {
    const code = (error as { code?: string; error_code?: string })?.code ?? (error as { error_code?: string })?.error_code;
    console.error("[billing] Mobile money checkout creation failed", code, error);
    if (code === "CHECKOUT_RESTRICTION_LEAVES_NO_PAYMENT_METHOD" || code === "CHECKOUT_HAS_NO_PAYMENT_METHOD") {
      return NextResponse.json(
        {
          error:
            "Mobile money is not enabled on the Bachs account yet. Turn on mobile money and adaptive pricing in Bachs, then try again.",
        },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: "Could not start mobile money checkout. Please try again." }, { status: 502 });
  }
}

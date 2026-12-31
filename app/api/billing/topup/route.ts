import { NextResponse } from "next/server";
import { z } from "zod";
import { checkoutSessions, db } from "@/db";
import { getDbUser } from "@/lib/businesses";
import {
  getAuthoritativeTopupPrice,
  getBachs,
  getBachsTopupProductId,
  getBillingReturnUrls,
  isBachsConfigured,
  isBachsHostedUrl,
  isSameOriginRequest,
} from "@/lib/billing/bachs";
import { resolveUserEntitlements } from "@/lib/entitlements";
import { canManageWorkspaceBilling } from "@/lib/workspaces";
import { CARD_CORRIDOR } from "@/lib/payment-methods";
import { DEFAULT_TOPUP_PACK_SLUG, getTopupPack, isTopupPackSlug } from "@/lib/plans-config";
import { enforceRateLimit } from "@/lib/rate-limit";

const idempotencySchema = z.string().uuid();

/**
 * Pack selection is optional so an older client still buys Boost. An unknown
 * slug is rejected rather than silently substituted: charging the wrong amount
 * for the wrong pack is worse than asking the customer to refresh.
 */
const requestSchema = z.object({
  pack: z.string().optional().default(DEFAULT_TOPUP_PACK_SLUG),
});

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }
  const user = await getDbUser();
  if (!user) return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  if (!(await canManageWorkspaceBilling(user.id))) return NextResponse.json({ error: "Only the owner of the active workspace can manage billing." }, { status: 403 });

  // Billing mutations spend money: cap them per workspace owner.
  const throttled = await enforceRateLimit("billing", request, [user.id]);
  if (throttled) return throttled;

  const parsedBody = requestSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsedBody.success || !isTopupPackSlug(parsedBody.data.pack)) {
    return NextResponse.json({ error: "Choose a valid credit pack." }, { status: 400 });
  }
  const pack = getTopupPack(parsedBody.data.pack);

  const ent = await resolveUserEntitlements(user.id);
  if (ent.suspended) {
    return NextResponse.json({ error: "Your account is suspended. Contact support." }, { status: 403 });
  }

  const productId = getBachsTopupProductId(pack.slug);
  if (!productId || !isBachsConfigured()) {
    return NextResponse.json(
      { error: `The ${pack.name} credit pack is not configured in Bachs yet.` },
      { status: 503 }
    );
  }

  const suppliedKey = request.headers.get("idempotency-key");
  const parsedKey = idempotencySchema.safeParse(suppliedKey);
  if (!parsedKey.success) {
    return NextResponse.json({ error: "Refresh and try top-up checkout again." }, { status: 400 });
  }

  // The pack is part of the key so a retry can never replay a session opened
  // for a different pack.
  const idempotencyKey = `topup-${pack.slug}-${user.id}-${parsedKey.data}`;

  try {
    const livePrice = await getAuthoritativeTopupPrice(pack.slug);
    const { successUrl, cancelUrl } = getBillingReturnUrls();

    const checkout = await getBachs().checkoutSessions.create(
      {
        product_cart: [{ product_id: productId, quantity: 1 }],
        customer: user.bachsCustomerId
          ? { customer_id: user.bachsCustomerId }
          : { email: user.email, name: user.name?.trim() || user.email.split("@")[0] },
        billing_currency: livePrice.currency,
        // The picker chose a card, so the hosted checkout is restricted to the
        // card corridor exactly like a card subscription checkout.
        payment_method_types: [CARD_CORRIDOR],
        metadata: {
          user_id: String(user.id),
          kind: "topup",
          pack: pack.slug,
          credits: String(pack.credits),
        },
        ...(successUrl ? { success_url: successUrl } : {}),
        ...(cancelUrl ? { cancel_url: cancelUrl } : {}),
      },
      { idempotencyKey }
    );

    if (!isBachsHostedUrl(checkout.checkout_url, "checkout")) {
      return NextResponse.json({ error: "Could not open checkout right now." }, { status: 502 });
    }

    await db
      .insert(checkoutSessions)
      .values({
        userId: user.id,
        bachsCheckoutId: checkout.checkout_id,
        idempotencyKey,
        kind: "topup",
        bachsProductId: productId,
        amountCents: livePrice.amountCents,
        currency: livePrice.currency,
        status: "created",
      })
      .onConflictDoNothing({ target: checkoutSessions.idempotencyKey });

    return NextResponse.json({
      checkoutUrl: checkout.checkout_url,
      pack: pack.slug,
      credits: pack.credits,
      amountCents: livePrice.amountCents,
      currency: livePrice.currency,
    });
  } catch (error) {
    const code =
      (error as { code?: string; error_code?: string }).code ??
      (error as { error_code?: string }).error_code;
    const message = (error as { message?: string }).message ?? "";
    console.error("[billing] Top-up checkout creation failed", code, error);
    // A restricted checkout with no usable card capability must be said
    // plainly — retrying cannot fix it.
    if (
      code === "CHECKOUT_RESTRICTION_LEAVES_NO_PAYMENT_METHOD" ||
      code === "CHECKOUT_HAS_NO_PAYMENT_METHOD" ||
      /requires a card|no card could be saved/i.test(message)
    ) {
      return NextResponse.json(
        {
          error:
            "Card payments are not enabled on the Bachs account yet. Turn on card payments in Bachs, or pay for the top-up with mobile money.",
        },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: "Could not start top-up checkout. Please try again." }, { status: 502 });
  }
}

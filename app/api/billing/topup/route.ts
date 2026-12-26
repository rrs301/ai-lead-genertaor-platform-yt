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
import { TOPUP_PACK } from "@/lib/plans-config";
import { enforceRateLimit } from "@/lib/rate-limit";

const idempotencySchema = z.string().uuid();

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

  const ent = await resolveUserEntitlements(user.id);
  if (ent.suspended) {
    return NextResponse.json({ error: "Your account is suspended. Contact support." }, { status: 403 });
  }

  const productId = getBachsTopupProductId();
  if (!productId || !isBachsConfigured()) {
    return NextResponse.json(
      { error: "Top-up credit packs are not configured in Bachs yet." },
      { status: 503 }
    );
  }

  const suppliedKey = request.headers.get("idempotency-key");
  const parsedKey = idempotencySchema.safeParse(suppliedKey);
  if (!parsedKey.success) {
    return NextResponse.json({ error: "Refresh and try top-up checkout again." }, { status: 400 });
  }

  const idempotencyKey = `topup-${user.id}-${parsedKey.data}`;

  try {
    const livePrice = await getAuthoritativeTopupPrice();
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
          credits: String(TOPUP_PACK.credits),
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
      credits: TOPUP_PACK.credits,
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

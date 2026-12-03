import { NextResponse } from "next/server";
import { z } from "zod";
import { getDbUser } from "@/lib/businesses";
import { bachsProductId, getBachs, isBachsHostedUrl, isSameOriginRequest } from "@/lib/billing/bachs";

const requestSchema = z.object({ cadence: z.enum(["monthly", "yearly"]) });
const idempotencySchema = z.string().uuid();

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const user = await getDbUser();
  if (!user) return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });

  const body = requestSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Choose a valid billing period." }, { status: 400 });
  const productId = bachsProductId(body.data.cadence);
  if (!productId) return NextResponse.json({ error: "Pro billing is not configured yet." }, { status: 503 });

  const suppliedKey = request.headers.get("idempotency-key");
  const parsedKey = idempotencySchema.safeParse(suppliedKey);
  if (!parsedKey.success) return NextResponse.json({ error: "Refresh and try checkout again." }, { status: 400 });

  try {
    const bachs = getBachs();
    const successUrl = process.env.BACHS_CHECKOUT_SUCCESS_URL;
    const cancelUrl = process.env.BACHS_CHECKOUT_CANCEL_URL;
    const checkout = await bachs.checkoutSessions.create({
      product_cart: [{ product_id: productId, quantity: 1 }],
      customer: user.bachsCustomerId
        ? { customer_id: user.bachsCustomerId }
        : { email: user.email, name: user.name?.trim() || user.email.split("@")[0] },
      billing_currency: "USD",
      metadata: { user_id: String(user.id) },
      ...(successUrl ? { success_url: successUrl } : {}),
      ...(cancelUrl ? { cancel_url: cancelUrl } : {}),
    }, { idempotencyKey: `checkout-${user.id}-${parsedKey.data}` });

    if (!isBachsHostedUrl(checkout.checkout_url, "checkout")) {
      console.error("[billing] Bachs returned an unexpected checkout host");
      return NextResponse.json({ error: "Could not open checkout right now." }, { status: 502 });
    }
    return NextResponse.json({ checkoutUrl: checkout.checkout_url });
  } catch (error) {
    console.error("[billing] Checkout creation failed", error);
    return NextResponse.json({ error: "Could not start checkout. Please try again." }, { status: 502 });
  }
}

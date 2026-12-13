import { BachsWebhookError, webhooks, type WebhookEvent } from "@bachs/sdk";
import { NextResponse } from "next/server";
import { processBachsWebhookEvent } from "@/lib/billing/subscriptions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const secret = process.env.BACHS_WEBHOOK_SECRET?.trim();
  if (!secret) {
    console.error("[billing] Bachs webhook secret is not configured");
    return NextResponse.json({ error: "Webhook is not configured." }, { status: 500 });
  }

  const rawBody = await request.text();
  let event: WebhookEvent;
  try {
    event = webhooks.constructEvent(rawBody, request.headers, secret);
  } catch (error) {
    if (error instanceof BachsWebhookError) {
      return NextResponse.json({ error: "Invalid webhook signature." }, { status: 400 });
    }
    console.error("[billing] Bachs webhook verification could not run", error);
    return NextResponse.json({ error: "Webhook verification failed." }, { status: 500 });
  }

  try {
    const result = await processBachsWebhookEvent(event);
    return NextResponse.json({ received: true, status: result.status });
  } catch (error) {
    console.error("[billing] Could not apply Bachs webhook event", event.id, error);
    return NextResponse.json({ error: "Could not apply webhook event." }, { status: 500 });
  }
}

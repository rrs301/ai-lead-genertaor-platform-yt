import { BachsWebhookError, webhooks, type WebhookEvent } from "@bachs/sdk";
import { after, NextResponse } from "next/server";
import { processBachsWebhookEvent } from "@/lib/billing/subscriptions";
import { syncWorkspaceAccountForWebhookEvent } from "@/lib/databuddy-accounts";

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
    // A processed event may have changed the plan or subscription state.
    // Run after the response so the ack never waits on analytics; failures
    // are logged inside the sync and never fail the webhook.
    if (result.status === "processed") after(() => syncWorkspaceAccountForWebhookEvent(event.id));
    return NextResponse.json({ received: true, status: result.status });
  } catch (error) {
    console.error("[billing] Could not apply Bachs webhook event", event.id, error);
    return NextResponse.json({ error: "Could not apply webhook event." }, { status: 500 });
  }
}

import { BachsWebhookError, webhooks, type WebhookEvent } from "@bachs/sdk";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, users } from "@/db";
import { eq, or } from "drizzle-orm";
import { applyBachsSubscriptionUpdate } from "@/lib/jobs/scheduler";
import { createNotification } from "@/lib/notifications";

const subscriptionSchema = z.object({
  subscription_id: z.string().optional(),
  id: z.string().optional(),
  customer: z.object({ customer_id: z.string().min(1) }).passthrough(),
  product_id: z.string().min(1),
  status: z.string().min(1),
  current_period_end: z.string().nullable().optional(),
  cancel_at_period_end: z.boolean().optional(),
  metadata: z.object({ user_id: z.union([z.string(), z.number()]) }).passthrough(),
}).passthrough();

const invoiceSchema = z.object({
  invoice_id: z.string().min(1),
  subscription: z.object({ subscription_id: z.string().min(1) }).nullable().optional(),
  customer: z.object({ customer_id: z.string().min(1), email: z.string().optional(), name: z.string().optional() }).passthrough(),
  status: z.string().optional(),
  total: z.string().optional(),
  currency: z.string().optional(),
  attempt_count: z.number().optional(),
  next_payment_attempt: z.string().nullable().optional(),
}).passthrough();

async function findUserForBilling(customerId: string, subscriptionId?: string | null) {
  const conditions = [eq(users.bachsCustomerId, customerId)];
  if (subscriptionId) conditions.push(eq(users.bachsSubscriptionId, subscriptionId));
  const [user] = await db.select({ id: users.id }).from(users).where(or(...conditions)).limit(1);
  return user?.id ?? null;
}

export async function POST(request: Request) {
  const secret = process.env.BACHS_WEBHOOK_SECRET;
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

  if (event.type === "invoice.paid" || event.type === "invoice.payment_failed") {
    const payload = invoiceSchema.safeParse(event.data);
    if (payload.success) {
      const customerId = payload.data.customer.customer_id;
      const subscriptionId = payload.data.subscription?.subscription_id ?? null;
      const userId = await findUserForBilling(customerId, subscriptionId);
      if (userId) {
        const isFailed = event.type === "invoice.payment_failed";
        const title = isFailed ? "Payment failed" : "Payment received";
        const body = isFailed
          ? `Your Pro renewal charge of ${payload.data.total ?? ""} ${payload.data.currency ?? "USD"} could not be collected. Please update your card in Manage billing.`
          : `Your Pro payment of ${payload.data.total ?? ""} ${payload.data.currency ?? "USD"} was received. Thank you.`;
        try {
          await createNotification({
            userId,
            kind: isFailed ? "billing_payment_failed" : "billing_payment_received",
            dedupeKey: `billing:${event.id}`,
            title,
            body,
            href: "/billing",
          });
        } catch (error) {
          console.error("[billing] Could not create billing notification", event.id, error);
        }
      }
    } else {
      console.error("[billing] Ignoring a malformed invoice event", event.id, payload.error.issues.map((issue) => issue.path.map(String).join(".")));
    }
    // Acknowledge invoice events (and malformed ones) to avoid retry storms.
    return NextResponse.json({ received: true });
  }

  if (!["customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"].includes(event.type)) {
    return NextResponse.json({ received: true });
  }

  const payload = subscriptionSchema.safeParse(event.data);
  const eventDate = new Date(event.created_at);
  if (!payload.success || !Number.isFinite(eventDate.getTime())) {
    console.error("[billing] Ignoring a malformed signed subscription event", event.id, payload.success ? "invalid event timestamp" : payload.error.issues.map((issue) => issue.path.map(String).join(".")));
    // This event cannot be repaired by delivery retries; acknowledge it to avoid a retry storm.
    return NextResponse.json({ received: true });
  }

  const subscriptionId = payload.data.subscription_id ?? payload.data.id;
  const rawUserId = String(payload.data.metadata.user_id);
  const userId = Number(rawUserId);
  const periodEnd = payload.data.current_period_end ? new Date(payload.data.current_period_end) : null;
  if (!subscriptionId || !Number.isSafeInteger(userId) || userId <= 0 || (periodEnd && !Number.isFinite(periodEnd.getTime()))) {
    console.error("[billing] Ignoring a signed subscription event with invalid identifiers", event.id);
    return NextResponse.json({ received: true });
  }

  try {
    await applyBachsSubscriptionUpdate(userId, {
      eventId: event.id,
      eventType: event.type,
      eventCreatedAt: eventDate,
      subscriptionId,
      customerId: payload.data.customer.customer_id,
      productId: payload.data.product_id,
      status: payload.data.status,
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: payload.data.cancel_at_period_end ?? false,
    });
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("[billing] Could not apply subscription event", event.id, error);
    return NextResponse.json({ error: "Could not apply subscription update." }, { status: 500 });
  }
}
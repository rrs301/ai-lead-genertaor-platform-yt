import { NextResponse } from "next/server";
import { z } from "zod";
import { getDbUser } from "@/lib/businesses";
import { isBachsConfigured, isSameOriginRequest } from "@/lib/billing/bachs";
import { cancelCustomerSubscription } from "@/lib/billing/subscriptions";
import { canManageWorkspaceBilling } from "@/lib/workspaces";
import { enforceRateLimit } from "@/lib/rate-limit";

const bodySchema = z
  .object({
    immediate: z.boolean().optional().default(false),
    reason: z.string().trim().max(200).optional(),
  })
  .optional();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  if (!isBachsConfigured()) {
    return NextResponse.json({ error: "Billing provider is not configured." }, { status: 503 });
  }

  const attemptKey = request.headers.get("idempotency-key");
  if (!attemptKey || !UUID_RE.test(attemptKey)) {
    return NextResponse.json({ error: "Refresh and try cancelling again." }, { status: 400 });
  }

  const rawBody = await request.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(rawBody);
  const immediate = parsed.success ? (parsed.data?.immediate ?? false) : false;
  const reason = parsed.success ? parsed.data?.reason : undefined;

  try {
    const result = await cancelCustomerSubscription({
      userId: user.id,
      immediate,
      reason,
      attemptKey,
    });
    return NextResponse.json(result);
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Could not cancel subscription.";
    const status = msg.includes("no active subscription") ? 409 : 502;
    return NextResponse.json({ error: msg }, { status });
  }
}

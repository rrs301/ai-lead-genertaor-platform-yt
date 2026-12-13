import { NextResponse } from "next/server";
import { reconcilePendingCheckouts } from "@/lib/billing/reconcile-pending";
import { isAuthorizedCron } from "@/lib/jobs/cron-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Scheduled recovery for checkouts that never got a webhook (browser closed,
 * mobile money delayed, network loss). It never marks a payment failed on a
 * timer: it only applies what the provider reports.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  if (!isAuthorizedCron(request, rawBody)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const summary = await reconcilePendingCheckouts();
  if (summary.unresolved > 0) {
    console.warn("[billing] Pending checkouts still unresolved", summary);
  }
  return NextResponse.json({ ok: true, ...summary });
}

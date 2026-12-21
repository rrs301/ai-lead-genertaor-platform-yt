import { NextResponse } from "next/server";
import { getDbUser } from "@/lib/businesses";
import { isSameOriginRequest } from "@/lib/billing/bachs";
import { reconcileUserSubscription } from "@/lib/billing/subscriptions";
import { canManageWorkspaceBilling } from "@/lib/workspaces";
import { enforceRateLimit } from "@/lib/rate-limit";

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

  const result = await reconcileUserSubscription(user.id, { source: "reconciliation" });
  return NextResponse.json(result, { status: result.ok ? 200 : 503 });
}

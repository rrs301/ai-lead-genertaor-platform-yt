import { NextResponse } from "next/server";
import { getDbUser } from "@/lib/businesses";
import { getBachs, isBachsHostedUrl, isSameOriginRequest } from "@/lib/billing/bachs";
import { canManageWorkspaceBilling } from "@/lib/workspaces";
import { enforceRateLimit } from "@/lib/rate-limit";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const user = await getDbUser();
  if (!user) return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  if (!(await canManageWorkspaceBilling(user.id))) return NextResponse.json({ error: "Only the owner of the active workspace can manage billing." }, { status: 403 });

  // Billing mutations spend money: cap them per workspace owner.
  const throttled = await enforceRateLimit("billing", request, [user.id]);
  if (throttled) return throttled;
  if (!user.bachsCustomerId) {
    return NextResponse.json({ error: "No Bachs billing account is linked yet." }, { status: 409 });
  }

  try {
    const session = await getBachs().customerPortal.createSession(user.bachsCustomerId);
    if (!isBachsHostedUrl(session.url, "portal")) {
      console.error("[billing] Bachs returned an unexpected portal host");
      return NextResponse.json({ error: "Could not open billing right now." }, { status: 502 });
    }
    return NextResponse.json({ portalUrl: session.url });
  } catch (error) {
    console.error("[billing] Portal session creation failed", error);
    return NextResponse.json({ error: "Could not open billing. Please try again." }, { status: 502 });
  }
}

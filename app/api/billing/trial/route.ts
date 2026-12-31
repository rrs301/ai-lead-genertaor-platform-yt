import { NextResponse } from "next/server";
import { getDbUser } from "@/lib/businesses";
import { isSameOriginRequest } from "@/lib/billing/bachs";
import { sendBillingEmailOnce } from "@/lib/billing/emails";
import { startFreeGrowthTrial } from "@/lib/credits";
import { EntitlementError } from "@/lib/entitlements";
import { createNotification } from "@/lib/notifications";
import { TRIAL_CONFIG } from "@/lib/plans-config";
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

  try {
    const { trial, expiresAt } = await startFreeGrowthTrial(user.id);

    await createNotification({
      userId: user.id,
      kind: "billing_notice",
      dedupeKey: `trial-started:${trial.id}`,
      title: "7-day Growth trial activated",
      body: `You have ${TRIAL_CONFIG.totalCredits} trial credits to explore Growth features through ${expiresAt.toDateString()}. No automatic charges.`,
      href: "/billing",
    }).catch(() => {});

    await sendBillingEmailOnce({
      userId: user.id,
      dedupeKey: `email:trial-started:${trial.id}`,
      event: { type: "trial_started", expiresAt, credits: TRIAL_CONFIG.totalCredits },
    }).catch(() => {});

    return NextResponse.json({
      ok: true,
      trial: {
        id: trial.id,
        expiresAt: expiresAt.toISOString(),
        creditsGranted: trial.creditsGranted,
      },
    });
  } catch (error) {
    if (error instanceof EntitlementError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[billing] Trial start failed", error);
    return NextResponse.json({ error: "Could not start the Growth trial." }, { status: 500 });
  }
}

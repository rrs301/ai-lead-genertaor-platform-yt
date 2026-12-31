import { isSuspendedUser } from "@/lib/auth";
import { getDbUser } from "@/lib/businesses";
import { computersConfigured } from "@/lib/computer/client";
import { createLeadRun, getActiveRun, getOwnedBusiness } from "@/lib/leads";
import { DEEP_SEARCH_COMING_SOON_MESSAGE, DEEP_SEARCH_ENABLED } from "@/lib/plans-config";
import { quotaMessage } from "@/lib/plans";
import { startLeadRun } from "@/lib/jobs/runner";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The local runner keeps working after the response via after(); give it the full window.
export const maxDuration = 300;

const json = (status: number, body: unknown) => Response.json(body, { status });

/**
 * POST { businessId, mode?: "quick" | "deep" } → { runId }. Returns the in-flight run instead of starting a second one.
 * "quick" = 1 credit; "deep" = 3 credits (Starter/Growth/Agency). Deep search is paused for
 * launch (DEEP_SEARCH_ENABLED) and rejected here with a "coming soon" error.
 */
export async function POST(request: Request) {
  const user = await getDbUser();
  if (!user) return json(401, { error: "Please sign in again." });
  if (isSuspendedUser(user)) return json(403, { error: "Your account is suspended. Contact support." });

  // A run spends AI and search credits, so cap the burst before any provider work.
  const throttled = await enforceRateLimit("leadGenerate", request, [user.id]);
  if (throttled) return throttled;

  const body = (await request.json().catch(() => null)) as { businessId?: string; mode?: string; evergreen?: boolean } | null;
  const requestedDeep = body?.mode === "deep";
  if (requestedDeep && !DEEP_SEARCH_ENABLED) {
    return json(403, { error: DEEP_SEARCH_COMING_SOON_MESSAGE, code: "DEEP_SEARCH_COMING_SOON" });
  }
  if (requestedDeep && !computersConfigured()) {
    return json(503, { error: "Deep search cloud browser service is not configured on this server." });
  }
  const mode = requestedDeep ? "deep" : "quick";
  const evergreen = body?.evergreen === true && mode === "quick";
  const business = await getOwnedBusiness(user.id, body?.businessId);
  if (!business) return json(404, { error: "Business not found." });
  if (business.status !== "ready") return json(409, { error: "This business is still being analyzed." });

  const active = await getActiveRun(business.id);
  if (active) return json(200, { runId: active.id, existing: true });

  if (!process.env.REQUESTY_API_KEY) {
    return json(500, { error: "The AI agent is not configured (REQUESTY_API_KEY missing)." });
  }

  const result = await createLeadRun({ userId: user.id, businessId: business.id, mode, evergreen, trigger: "manual" });
  if (result.kind === "active") return json(200, { runId: result.runId, existing: true });
  if (result.kind === "quota") {
    return json(429, {
      error: result.message || quotaMessage(result.usage, mode),
      code: "QUOTA_EXCEEDED",
      usage: result.usage,
    });
  }
  if (result.kind === "forbidden") {
    return json(403, {
      error: result.reason ?? "Your current plan does not support this search mode.",
      code: "code" in result ? result.code : "PLAN_UPGRADE_REQUIRED",
      usage: "usage" in result ? result.usage : undefined,
    });
  }
  if (result.kind !== "created") return json(409, { error: "This business is unavailable." });

  const dispatchStarted = Date.now();
  try {
    const runner = await startLeadRun(result.runId);
    console.log(`[leads/generate] runId=${result.runId} runner=${runner} dispatchMs=${Date.now() - dispatchStarted}`);
    return json(202, { runId: result.runId, runner, mode, creditsReserved: result.creditsReserved });
  } catch (err) {
    console.error(`[leads/generate] dispatch failed runId=${result.runId} dispatchMs=${Date.now() - dispatchStarted}:`, err);
    return json(503, { error: "The lead agent could not start. Reserved credits were refunded." });
  }
}

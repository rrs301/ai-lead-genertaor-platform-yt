import { sql } from "drizzle-orm";
import { db } from "@/db";
import { cloudhikeConfig, publicAppUrl } from "@/lib/jobs/config";
import { resilienceSnapshot } from "@/lib/resilience";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type DependencyCheck = { ok: boolean; reason?: string };

/**
 * Liveness plus configuration checks.
 * The database is the only hard dependency, so a missing optional key does not
 * take the app out of a load balancer. The extra checks tell an operator which
 * feature is switched off.
 */
export async function GET() {
  const checks: Record<string, DependencyCheck> = {};
  let databaseOk = true;

  try {
    await db.execute(sql`select 1`);
    checks.database = { ok: true };
  } catch (error) {
    databaseOk = false;
    console.error("[health] Database check failed:", (error as Error).message);
    checks.database = { ok: false, reason: "Database connection failed." };
  }

  const jobs = cloudhikeConfig();
  checks.jobs = jobs
    ? { ok: true }
    : {
        ok: false,
        reason: !process.env.JOBS_API_URL || !process.env.JOBS_API_KEY
          ? "CloudHike Jobs keys are not set."
          : !publicAppUrl()
            ? "No app URL is set (APP_URL, NEXT_PUBLIC_APP_URL or NEXT_PUBLIC_SITE_URL)."
            : "The app URL is not public, so CloudHike cannot call it back.",
      };

  checks.payments = process.env.BACHS_API_KEY?.trim()
    ? { ok: true }
    : { ok: false, reason: "BACHS_API_KEY is not set." };

  const productKeys = [
    "BACHS_STARTER_MONTHLY_PRODUCT_ID",
    "BACHS_STARTER_YEARLY_PRODUCT_ID",
    "BACHS_GROWTH_MONTHLY_PRODUCT_ID",
    "BACHS_GROWTH_YEARLY_PRODUCT_ID",
    "BACHS_AGENCY_MONTHLY_PRODUCT_ID",
    "BACHS_AGENCY_YEARLY_PRODUCT_ID",
    "BACHS_TOPUP_5_PRODUCT_ID",
  ];
  const missingProducts = productKeys.filter((key) => !process.env[key]?.trim());
  checks.paymentsProducts = missingProducts.length
    ? { ok: false, reason: `Missing Bachs product IDs (those checkouts fail): ${missingProducts.join(", ")}` }
    : { ok: true };
  if (!process.env.BACHS_WEBHOOK_SECRET?.trim()) {
    checks.paymentsProducts = {
      ok: false,
      reason: `${missingProducts.length ? `${missingProducts.join(", ")}; ` : ""}BACHS_WEBHOOK_SECRET is not set (paid upgrades never sync).`,
    };
  }

  // The Sprint and Scale packs degrade gracefully when unconfigured (their
  // cards are disabled in the picker), so this is informational rather than a
  // hard health failure — production smoke must not break before the two new
  // product IDs are added to the deployment.
  const packKeys = ["BACHS_TOPUP_15_PRODUCT_ID", "BACHS_TOPUP_40_PRODUCT_ID"];
  const missingPacks = packKeys.filter((key) => !process.env[key]?.trim());
  checks.creditPacks = missingPacks.length
    ? { ok: false, reason: `Credit packs unavailable (cards disabled for them): ${missingPacks.join(", ")}` }
    : { ok: true };

  checks.auth = process.env.NEON_AUTH_BASE_URL?.trim() && process.env.NEON_AUTH_COOKIE_SECRET?.trim()
    ? { ok: true }
    : { ok: false, reason: "NEON_AUTH_BASE_URL or NEON_AUTH_COOKIE_SECRET is not set." };

  checks.ai = process.env.REQUESTY_API_KEY?.trim()
    ? { ok: true }
    : { ok: false, reason: "REQUESTY_API_KEY is not set (no lead runs)." };

  checks.email = process.env.RESEND_API_KEY?.trim() && process.env.RESEND_FROM_EMAIL?.trim()
    ? { ok: true }
    : { ok: false, reason: "RESEND_API_KEY or RESEND_FROM_EMAIL is not set." };

  checks.monitoring =
    process.env.NEXT_PUBLIC_SENTRY_DSN?.trim() || process.env.SENTRY_DSN?.trim()
      ? { ok: true }
      : { ok: false, reason: "No Sentry DSN is set." };

  return Response.json(
    {
      ok: databaseOk,
      status: databaseOk ? "healthy" : "unhealthy",
      // Commit serving this response (set by Vercel). CI smoke tests poll this
      // to prove the new deployment — not the previous one — is answering.
      version: process.env.VERCEL_GIT_COMMIT_SHA?.trim() || null,
      timestamp: new Date().toISOString(),
      checks,
      // Phase 3: process-local circuit-breaker states for the instance serving
      // this request — which outbound dependency is currently failing fast.
      // Informational: an open breaker does not make the app itself unhealthy.
      resilience: { breakers: resilienceSnapshot() },
    },
    { status: databaseOk ? 200 : 503, headers: { "cache-control": "no-store" } }
  );
}

import "server-only";
import { after } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db, leadRuns } from "@/db";
import { runLeadAgent } from "@/lib/ai/lead-agent";
import { settleRunReservation } from "@/lib/credits";
import { createRunAlert, deliverImmediateNotifications } from "@/lib/notifications";
import { cloudhikeConfig, verifyCloudhikeSignature } from "@/lib/jobs/config";

/**
 * Background runner for lead generation.
 *  - Production with CloudHike Jobs configured → CloudHike calls /api/jobs/lead-agent (up to 5 min).
 *  - Otherwise (local dev, or CloudHike unavailable) → runs in-process with `after()`.
 */

export { cloudhikeConfig, verifyCloudhikeSignature };

export async function startLeadRun(runId: string): Promise<"local" | "cloudhike"> {
  try {
    return await dispatchLeadRun(runId);
  } catch (error) {
    const [failed] = await db.update(leadRuns).set({
      status: "failed", currentStep: "Failed", thinking: null,
      error: "The lead agent could not start. Please try again.", finishedAt: new Date(),
    }).where(and(eq(leadRuns.id, runId), eq(leadRuns.status, "queued"))).returning({ mode: leadRuns.mode, leadsFound: leadRuns.leadsFound });
    if (failed) {
      await settleRunReservation(runId, {
        status: "failed",
        mode: failed.mode,
        leadsFound: failed.leadsFound,
        failureReason: "Lead agent failed to dispatch.",
      }).catch(() => {});
    }
    throw error;
  }
}

async function dispatchLeadRun(runId: string): Promise<"local" | "cloudhike"> {
  const cloud = process.env.NODE_ENV === "production" ? cloudhikeConfig() : null;

  if (cloud) {
    try {
      const res = await fetch(`${cloud.apiUrl}/runs`, {
        method: "POST",
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
        headers: { "content-type": "application/json", "x-api-key": cloud.apiKey },
        body: JSON.stringify({
          url: `${cloud.appUrl}/api/jobs/lead-agent`,
          method: "POST",
          body: { runId },
          timeoutSeconds: 300,
          // The agent is not safe to run twice in parallel; the endpoint is also idempotent.
          retries: 0,
          callbackUrl: `${cloud.appUrl}/api/jobs/webhook`,
        }),
      });
      if (!res.ok) throw new Error(`CloudHike answered ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
      const job = (await res.json()) as { id?: string };
      if (!job.id) throw new Error("CloudHike did not return a run id");
      await db.update(leadRuns).set({ runner: "cloudhike", jobRunId: job.id }).where(eq(leadRuns.id, runId));
      return "cloudhike";
    } catch (err) {
      console.error("[jobs] CloudHike run could not be started, falling back to the local runner:", err);
    }
  }

  await db.update(leadRuns).set({ runner: "local", jobRunId: null }).where(eq(leadRuns.id, runId));
  // Respond now; keep running the agent in this server process after the response is sent.
  startLeadAgentInBackground(runId);
  return "local";
}

/**
 * Runs the agent *after* the response has been sent: `after()` becomes `waitUntil` on Vercel, so
 * the invocation lives until the promise settles, bounded by the route's `maxDuration` (300 s).
 *
 * The CloudHike callback route needs this too. Cloudflare proxies APP_URL and answers 524
 * ("error code: 524") to any origin response it holds open past its proxy timeout — far shorter
 * than `RUN_BUDGET_MS` — so running the agent inside the request made every long run fail with
 * CloudHike's "The URL answered 524.". Answering at once removes that ceiling; the agent finalizes
 * the run itself, and `expireStaleLeadRuns()` fails and refunds one whose process dies.
 */
export function startLeadAgentInBackground(runId: string): void {
  after(async () => {
    try {
      await runLeadAgent(runId);
    } catch (err) {
      console.error("[jobs] background lead run crashed:", err);
      // "queued" as well as "running": a crash before the agent claims the run would otherwise
      // sit unanswered until the stale-run sweep picks it up.
      const [crashed] = await db.update(leadRuns).set({
        status: "failed", currentStep: "Failed", error: "The lead agent stopped unexpectedly.",
        thinking: null, needsHuman: false, finishedAt: new Date(),
      }).where(and(eq(leadRuns.id, runId), inArray(leadRuns.status, ["queued", "running"])))
        .returning({ userId: leadRuns.userId, mode: leadRuns.mode, leadsFound: leadRuns.leadsFound, stopRequested: leadRuns.stopRequested });
      if (crashed) {
        await settleRunReservation(runId, {
          status: "failed",
          mode: crashed.mode,
          leadsFound: crashed.leadsFound,
          stopRequested: crashed.stopRequested,
          failureReason: "Lead agent crashed unexpectedly.",
        }).catch(() => {});
      }
      const [run] = crashed?.userId ? [crashed] : await db.select({ userId: leadRuns.userId }).from(leadRuns).where(eq(leadRuns.id, runId)).limit(1);
      if (run?.userId) {
        await createRunAlert(runId, "failed", "The lead agent stopped unexpectedly.").catch((e) => console.error("[notifications] Could not create runner failure alert:", e));
        await deliverImmediateNotifications(run.userId).catch((e) => console.error("[notifications] Could not send runner failure alert:", e));
      }
    }
  });
}

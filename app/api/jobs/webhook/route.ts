import { and, eq, inArray } from "drizzle-orm";
import { db, leadRuns } from "@/db";
import { isSynchronousRunAnswer, verifyCloudhikeSignature } from "@/lib/jobs/config";
import { settleRunReservation } from "@/lib/credits";
import { createRunAlert, deliverImmediateNotifications } from "@/lib/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type FinishedJob = {
  id?: string;
  status?: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  error?: string | null;
  response?: { status?: number; body?: unknown } | null;
};

/**
 * CloudHike posts the finished job here. The agent normally finalizes the run itself; this only
 * repairs runs left non-final (e.g. the job timed out or the worker was cancelled).
 *
 * A job only reaches this point a second after dispatch, because /api/jobs/lead-agent answers as
 * soon as it has taken the run: success therefore means "accepted", not "finished", and must not
 * settle a run the agent is still working on.
 */
export async function POST(request: Request) {
  const started = Date.now();
  const raw = await request.text();
  if (!verifyCloudhikeSignature(raw, request.headers.get("x-cloudhike-signature"))) {
    console.warn(`[jobs/webhook] bad signature durationMs=${Date.now() - started}`);
    return Response.json({ error: "bad signature" }, { status: 401 });
  }

  let job: FinishedJob;
  try {
    job = JSON.parse(raw) as FinishedJob;
  } catch {
    console.warn(`[jobs/webhook] invalid JSON durationMs=${Date.now() - started}`);
    return Response.json({ error: "invalid JSON" }, { status: 400 });
  }
  const jobRunId = job.id ?? request.headers.get("x-cloudhike-run-id");
  if (!jobRunId || !job.status || job.status === "queued" || job.status === "running") {
    console.log(`[jobs/webhook] ignored jobRunId=${jobRunId ?? "none"} status=${job.status ?? "none"} durationMs=${Date.now() - started}`);
    return Response.json({ ok: true });
  }

  const succeeded = job.status === "succeeded";
  // An acknowledgement (or an answer we cannot read) proves nothing about the run: leave it to the
  // agent, which finalizes it, and to expireStaleLeadRuns(), which fails one that never does.
  if (succeeded && !isSynchronousRunAnswer(job.response?.body)) {
    console.log(`[jobs/webhook] acknowledged jobRunId=${jobRunId} durationMs=${Date.now() - started}`);
    return Response.json({ ok: true });
  }
  const [run] = await db
    .update(leadRuns)
    .set(
      succeeded
        ? { status: "succeeded", progress: 100, thinking: null, finishedAt: new Date() }
        : {
            status: "failed",
            thinking: null,
            currentStep: "Failed",
            error: job.error || (job.status === "cancelled" ? "The background job was cancelled." : "The background job failed."),
            finishedAt: new Date(),
          }
    )
    .where(and(eq(leadRuns.jobRunId, jobRunId), inArray(leadRuns.status, ["queued", "running"])))
    .returning({ id: leadRuns.id, userId: leadRuns.userId, mode: leadRuns.mode, leadsFound: leadRuns.leadsFound, stopRequested: leadRuns.stopRequested });
  if (run) {
    // Settle the credit reservation like every other finalizing path; a
    // terminalized run would otherwise strand its reserved credits forever.
    await settleRunReservation(run.id, {
      status: succeeded ? "succeeded" : "failed",
      mode: run.mode,
      leadsFound: run.leadsFound,
      stopRequested: run.stopRequested,
      failureReason: succeeded ? undefined : job.error || "The background job ended without finishing the run.",
    }).catch((error) => console.error("[jobs/webhook] Reservation settlement failed:", error));
  }
  if (run?.userId) {
    await createRunAlert(run.id, succeeded ? "succeeded" : "failed", job.error).catch((error) => console.error("[notifications] Could not create CloudHike result alert:", error));
    await deliverImmediateNotifications(run.userId).catch((error) => console.error("[notifications] Could not deliver CloudHike result alert:", error));
  }

  console.log(
    run
      ? `[jobs/webhook] repaired runId=${run.id} jobRunId=${jobRunId} status=${succeeded ? "succeeded" : "failed"} durationMs=${Date.now() - started}${job.error ? ` error=${String(job.error).slice(0, 120)}` : ""}`
      : `[jobs/webhook] no matching run jobRunId=${jobRunId} status=${job.status} durationMs=${Date.now() - started}`,
  );

  return Response.json({ ok: true });
}

import { startLeadAgentInBackground, verifyCloudhikeSignature } from "@/lib/jobs/runner";
import { uuidRe } from "@/lib/leads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Called by CloudHike Jobs (production only). Delivery is at-least-once, so runLeadAgent only
 * claims a "queued" run — a duplicate call for a running/finished run is skipped.
 *
 * The answer is an acknowledgement, not the result: the agent keeps working after the response is
 * sent. Holding the response open until the run finished outlasted the proxy timeout of the
 * Cloudflare in front of APP_URL, which answered 524 and failed the run with CloudHike's
 * "The URL answered 524."; `POST /api/jobs/webhook` reads this body to tell the two apart.
 */
export async function POST(request: Request) {
  const started = Date.now();
  const raw = await request.text();
  if (!verifyCloudhikeSignature(raw, request.headers.get("x-cloudhike-signature"))) {
    console.warn(`[jobs/lead-agent] bad signature durationMs=${Date.now() - started}`);
    return Response.json({ error: "bad signature" }, { status: 401 });
  }

  let runId: unknown;
  try {
    runId = (JSON.parse(raw) as { runId?: unknown }).runId;
  } catch {}
  if (typeof runId !== "string" || !uuidRe.test(runId)) {
    console.warn(`[jobs/lead-agent] invalid runId durationMs=${Date.now() - started}`);
    return Response.json({ error: "runId required" }, { status: 400 });
  }

  startLeadAgentInBackground(runId);
  const durationMs = Date.now() - started;
  console.log(`[jobs/lead-agent] acknowledged runId=${runId} durationMs=${durationMs}`);
  return Response.json({ accepted: true, runId }, { status: 202 });
}

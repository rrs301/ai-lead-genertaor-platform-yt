import { isAuthorizedCron } from "@/lib/jobs/cron-auth";
import { processWaitlistDeliveries } from "@/lib/waitlist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const raw = await request.text();
  if (!isAuthorizedCron(request, raw)) return Response.json({ error: "Invalid signature." }, { status: 401 });
  try {
    const result = await processWaitlistDeliveries();
    return Response.json({ ok: true, ...result });
  } catch {
    return Response.json({ error: "Waitlist email processing failed." }, { status: 503 });
  }
}

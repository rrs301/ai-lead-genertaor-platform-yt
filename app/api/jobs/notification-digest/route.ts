import { z } from "zod";
import { deliverDailyDigest } from "@/lib/notifications";
import { verifyCloudhikeSignature } from "@/lib/jobs/runner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifyCloudhikeSignature(raw, request.headers.get("x-cloudhike-signature"))) {
    return Response.json({ error: "Invalid signature." }, { status: 401 });
  }
  let payload: unknown;
  try { payload = JSON.parse(raw); }
  catch { return Response.json({ error: "Invalid digest payload." }, { status: 400 }); }
  const parsed = z.object({ userId: z.number().int().positive() }).safeParse(payload);
  if (!parsed.success) return Response.json({ error: "A valid userId is required." }, { status: 400 });
  const result = await deliverDailyDigest(parsed.data.userId);
  return Response.json({ ok: true, ...result });
}

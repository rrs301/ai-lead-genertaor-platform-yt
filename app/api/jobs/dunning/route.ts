import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runDunningSweep } from "@/lib/billing/subscriptions";
import { verifyCloudhikeSignature } from "@/lib/jobs/runner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isAuthorizedCron(request: Request, rawBody: string): boolean {
  if (verifyCloudhikeSignature(rawBody, request.headers.get("x-cloudhike-signature"))) {
    return true;
  }
  const secret = process.env.CRON_SECRET?.trim();
  const auth = request.headers.get("authorization");
  if (!secret || !auth?.startsWith("Bearer ")) return false;
  const token = auth.slice(7).trim();
  const a = Buffer.from(token);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (!isAuthorizedCron(request, rawBody)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const summary = await runDunningSweep();
  return NextResponse.json({ ok: true, ...summary });
}

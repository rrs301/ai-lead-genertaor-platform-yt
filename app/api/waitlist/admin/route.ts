import { asc, desc, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, waitlistCampaigns, waitlistSubscribers } from "@/db";
import { isSameOriginRequest } from "@/lib/billing/bachs";
import { getDbUser } from "@/lib/businesses";
import { isAdminUser } from "@/lib/entitlements";
import { processWaitlistDeliveries, startLaunchCampaign } from "@/lib/waitlist";

async function authorizedAdmin() {
  const user = await getDbUser();
  return user && isAdminUser(user) ? user : null;
}

export async function GET(request: Request) {
  const admin = await authorizedAdmin();
  if (!admin) return NextResponse.json({ error: "Administrator privileges required." }, { status: 403 });
  try {
    if (new URL(request.url).searchParams.get("format") === "csv") {
      const confirmed = await db.select({ email: waitlistSubscribers.email, confirmedAt: waitlistSubscribers.confirmedAt })
        .from(waitlistSubscribers).where(eq(waitlistSubscribers.status, "confirmed")).orderBy(asc(waitlistSubscribers.confirmedAt));
      const escape = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;
      const rows = ["email,confirmed_at", ...confirmed.map((row) => `${escape(row.email)},${escape(row.confirmedAt?.toISOString() ?? "")}`)];
      return new Response(rows.join("\r\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": "attachment; filename=flowmuse-confirmed-subscribers.csv", "cache-control": "no-store, private" } });
    }
    const [totals] = await db.select({
      total: sql<number>`count(*)::int`,
      confirmed: sql<number>`count(*) filter (where ${waitlistSubscribers.status} = 'confirmed')::int`,
      pending: sql<number>`count(*) filter (where ${waitlistSubscribers.status} = 'pending')::int`,
      unsubscribed: sql<number>`count(*) filter (where ${waitlistSubscribers.status} = 'unsubscribed')::int`,
    }).from(waitlistSubscribers);
    const growthLatest = await db.select({ month: sql<string>`to_char(${waitlistSubscribers.createdAt}, 'YYYY-MM')`, signups: sql<number>`count(*)::int` })
      .from(waitlistSubscribers).groupBy(sql`to_char(${waitlistSubscribers.createdAt}, 'YYYY-MM')`)
      .orderBy(desc(sql`to_char(${waitlistSubscribers.createdAt}, 'YYYY-MM')`)).limit(12);
    const growth = growthLatest.reverse();
    const [campaign] = await db.select({ status: waitlistCampaigns.status, startedAt: waitlistCampaigns.startedAt, completedAt: waitlistCampaigns.completedAt }).from(waitlistCampaigns).where(eq(waitlistCampaigns.id, "launch-announcement")).limit(1);
    return NextResponse.json({ totals, growth, campaign: campaign ?? null }, { headers: { "cache-control": "no-store, private" } });
  } catch {
    return NextResponse.json({ error: "Waitlist data is temporarily unavailable." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const admin = await authorizedAdmin();
  if (!admin) return NextResponse.json({ error: "Administrator privileges required." }, { status: 403 });
  const body = z.object({ action: z.literal("send_launch_announcement") }).safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid waitlist action." }, { status: 400 });
  try {
    const started = await startLaunchCampaign(admin.id);
    if (started) await processWaitlistDeliveries(5);
    return NextResponse.json({ ok: true, started, message: started ? "Launch announcement queued for confirmed subscribers." : "The launch announcement has already been queued." }, { status: started ? 202 : 200 });
  } catch {
    return NextResponse.json({ error: "Could not queue the launch announcement." }, { status: 503 });
  }
}

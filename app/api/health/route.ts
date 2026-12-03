import { sql } from "drizzle-orm";
import { db } from "@/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db.execute(sql`select 1`);
    return Response.json(
      { ok: true, status: "healthy", timestamp: new Date().toISOString() },
      { status: 200, headers: { "cache-control": "no-store" } }
    );
  } catch (error) {
    console.error("[health] Database check failed:", (error as Error).message);
    return Response.json(
      { ok: false, status: "unhealthy" },
      { status: 503, headers: { "cache-control": "no-store" } }
    );
  }
}

import { and, desc, eq } from "drizzle-orm";
import { businesses, db, leads } from "@/db";
import { authenticateApiKey } from "@/lib/api-keys";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await authenticateApiKey(request.headers.get("authorization"));
  if (!auth) {
    return Response.json({ error: "Invalid or missing API key." }, { status: 401 });
  }
  if (!auth.allowed) {
    return Response.json(
      { error: "API access is not active on your current plan or subscription status." },
      { status: 403 }
    );
  }

  // Keyed by the key's owner, so one busy integration cannot exhaust another's budget.
  const throttled = await enforceRateLimit("apiV1", request, [auth.userId]);
  if (throttled) return throttled;

  const { searchParams } = new URL(request.url);
  const businessId = searchParams.get("businessId");
  const limit = Math.max(1, Math.min(100, Number(searchParams.get("limit") ?? 25) || 25));

  const conditions = [eq(businesses.userId, auth.userId)];
  if (businessId) conditions.push(eq(businesses.id, businessId));

  const rows = await db
    .select({
      id: leads.id,
      businessId: leads.businessId,
      businessName: businesses.name,
      platform: leads.platform,
      personName: leads.personName,
      username: leads.username,
      role: leads.role,
      company: leads.company,
      companyDomain: leads.companyDomain,
      email: leads.email,
      score: leads.score,
      intentScore: leads.intentScore,
      fitScore: leads.fitScore,
      reason: leads.reason,
      postUrl: leads.postUrl,
      outreachStatus: leads.outreachStatus,
      createdAt: leads.createdAt,
    })
    .from(leads)
    .innerJoin(businesses, eq(businesses.id, leads.businessId))
    .where(and(...conditions))
    .orderBy(desc(leads.createdAt))
    .limit(limit);

  return Response.json({
    plan: auth.entitlements.effectivePlan,
    count: rows.length,
    leads: rows,
  });
}

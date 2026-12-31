import { getDbUser } from "@/lib/businesses";
import { getDashboardData, getOwnedBusiness } from "@/lib/leads";

export const dynamic = "force-dynamic";

/** GET ?businessId=&range=7|30 → stats, leads per day, count per platform, 5 most recent leads. */
export async function GET(request: Request) {
  const user = await getDbUser();
  if (!user) return Response.json({ error: "Please sign in again." }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const business = await getOwnedBusiness(user.id, params.get("businessId"));
  if (!business) return Response.json({ error: "Business not found." }, { status: 404 });
  const range = params.get("range") === "30" ? 30 : 7;
  return Response.json(await getDashboardData(business.id, range), { headers: { "cache-control": "no-store" } });
}

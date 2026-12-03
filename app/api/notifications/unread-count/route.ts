import { getDbUser } from "@/lib/businesses";
import { getUnreadNotificationCount } from "@/lib/notifications";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getDbUser();
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  const count = await getUnreadNotificationCount(user.id);
  return Response.json({ count }, { headers: { "cache-control": "no-store" } });
}

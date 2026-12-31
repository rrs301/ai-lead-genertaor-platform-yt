import { getDbUser } from "@/lib/businesses";
import { computersConfigured, ensureBrowser, getPreviewUrl } from "@/lib/computer/client";
import { resolveUserEntitlements } from "@/lib/entitlements";
import { computerErrorResponse, markComputerViewed, startUserComputer } from "@/lib/computer/store";
import { DEEP_SEARCH_COMING_SOON_MESSAGE, DEEP_SEARCH_ENABLED } from "@/lib/plans-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

/** POST → starts (or creates) the user's computer, opens Chrome, returns an interactive preview URL. */
export async function POST() {
  const user = await getDbUser();
  if (!user) return Response.json({ error: "Please sign in again." }, { status: 401 });
  if (!DEEP_SEARCH_ENABLED) {
    return Response.json({ error: DEEP_SEARCH_COMING_SOON_MESSAGE, code: "DEEP_SEARCH_COMING_SOON" }, { status: 403 });
  }
  const ent = await resolveUserEntitlements(user.id);
  if (!computersConfigured() || !ent.limits.features.deepSearch || ent.suspended || ent.paidFeaturesRestricted) {
    return Response.json({ error: "Deep search is not available on your plan." }, { status: 403 });
  }
  try {
    const computer = await startUserComputer(user.id);
    await ensureBrowser(computer.id);
    await markComputerViewed(user.id);
    return Response.json({ state: computer.state, previewUrl: await getPreviewUrl(computer.id, false) });
  } catch (err) {
    return computerErrorResponse(err);
  }
}

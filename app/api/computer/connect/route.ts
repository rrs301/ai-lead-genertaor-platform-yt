import { getDbUser } from "@/lib/businesses";
import { computersConfigured, getPreviewUrl, openUrl } from "@/lib/computer/client";
import { resolveUserEntitlements } from "@/lib/entitlements";
import { computerErrorResponse, markComputerViewed, setConnection, startUserComputer } from "@/lib/computer/store";
import { SOCIAL_CONFIG, isSocialPlatform } from "@/lib/social-platforms";
import { DEEP_SEARCH_COMING_SOON_MESSAGE, DEEP_SEARCH_ENABLED } from "@/lib/plans-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

/**
 * POST { platform } → starts the user's computer, opens that platform's login page and returns an
 * interactive preview URL. The user signs in themselves — we never see or type their password.
 */
export async function POST(request: Request) {
  const user = await getDbUser();
  if (!user) return Response.json({ error: "Please sign in again." }, { status: 401 });
  if (!DEEP_SEARCH_ENABLED) {
    return Response.json({ error: DEEP_SEARCH_COMING_SOON_MESSAGE, code: "DEEP_SEARCH_COMING_SOON" }, { status: 403 });
  }
  const ent = await resolveUserEntitlements(user.id);
  if (!computersConfigured() || !ent.limits.features.deepSearch || ent.suspended || ent.paidFeaturesRestricted) {
    return Response.json({ error: "Deep search is not available on your plan." }, { status: 403 });
  }
  const { platform } = ((await request.json().catch(() => null)) ?? {}) as { platform?: unknown };
  if (!isSocialPlatform(platform)) return Response.json({ error: "Unknown platform." }, { status: 400 });

  try {
    const computer = await startUserComputer(user.id);
    await openUrl(computer.id, SOCIAL_CONFIG[platform].loginUrl);
    await setConnection(user.id, platform, "connecting");
    await markComputerViewed(user.id);
    return Response.json({ state: computer.state, previewUrl: await getPreviewUrl(computer.id, false) });
  } catch (err) {
    return computerErrorResponse(err);
  }
}

import { getDbUser } from "@/lib/businesses";
import { getUserIntegration } from "@/lib/integrations/composio";
import { listNotionTargets, listSlackChannels } from "@/lib/integrations/targets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getDbUser();
  if (!user) return Response.json({ error: "Please sign in again." }, { status: 401 });

  const provider = new URL(request.url).searchParams.get("provider");
  if (provider !== "slack" && provider !== "notion") {
    return Response.json({ error: "Targets lookup is only supported for Slack and Notion." }, { status: 400 });
  }

  const integration = await getUserIntegration(user.id, provider);
  if (!integration || integration.status !== "connected") {
    return Response.json({ error: `Connect ${provider} first.` }, { status: 400 });
  }

  try {
    if (provider === "slack") {
      const channels = await listSlackChannels(user.id);
      return Response.json({ targets: channels });
    }
    const databases = await listNotionTargets(user.id);
    return Response.json({ targets: databases });
  } catch (err) {
    console.error(`[integrations/targets] ${provider} failed:`, err);
    return Response.json(
      { error: err instanceof Error ? err.message : "Could not load destinations." },
      { status: 502 },
    );
  }
}

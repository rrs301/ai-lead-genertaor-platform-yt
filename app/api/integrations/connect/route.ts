import { z } from "zod";
import { getDbUser } from "@/lib/businesses";
import {
  createConnectLink,
  getUserIntegration,
  isProviderConfigured,
  listUserIntegrations,
} from "@/lib/integrations/composio";
import { INTEGRATION_PROVIDERS, isIntegrationProvider } from "@/lib/integrations/providers";
import { getPlan } from "@/lib/plans";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  provider: z.string(),
});

function resolveOrigin(request: Request) {
  const configured =
    process.env.APP_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // fall through to request origin
    }
  }
  return new URL(request.url).origin;
}

export async function POST(request: Request) {
  const user = await getDbUser();
  if (!user) return Response.json({ error: "Please sign in again." }, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !isIntegrationProvider(parsed.data.provider)) {
    return Response.json({ error: "Unknown integration provider." }, { status: 400 });
  }
  const provider = parsed.data.provider;

  if (!isProviderConfigured()) {
    return Response.json(
      { error: "Composio is not configured on this server yet (COMPOSIO_API_KEY missing)." },
      { status: 503 },
    );
  }

  // Free plan allows 1 active integration; Pro allows all providers.
  if (getPlan(user) !== "pro") {
    const existing = await listUserIntegrations(user.id);
    const current = await getUserIntegration(user.id, provider);
    const otherConnected = existing.filter(
      (row) => row.provider !== provider && row.status === "connected",
    );
    if (otherConnected.length >= 1 && current?.status !== "connected") {
      return Response.json(
        {
          error: `Free plan includes 1 active integration (${INTEGRATION_PROVIDERS.find((p) => p.id === otherConnected[0].provider)?.name ?? otherConnected[0].provider} is already connected). Upgrade to Pro for unlimited integrations.`,
        },
        { status: 403 },
      );
    }
  }

  try {
    const callbackUrl = `${resolveOrigin(request)}/api/integrations/callback?provider=${encodeURIComponent(provider)}`;
    const link = await createConnectLink(user.id, provider, callbackUrl);
    return Response.json({ redirectUrl: link.redirectUrl });
  } catch (err) {
    console.error("[integrations/connect] failed:", err);
    return Response.json(
      { error: err instanceof Error ? err.message : "Could not start OAuth connection." },
      { status: 500 },
    );
  }
}

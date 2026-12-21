import { z } from "zod";
import { getDbUser } from "@/lib/businesses";
import { createConnectLink, isProviderConfigured } from "@/lib/integrations/composio";
import { isIntegrationProvider } from "@/lib/integrations/providers";
import { assertCanConnectApp, EntitlementError } from "@/lib/entitlements";
import { enforceRateLimit } from "@/lib/rate-limit";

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

  // Creating a connect link opens an OAuth handshake against a paid provider.
  const throttled = await enforceRateLimit("integrations", request, [user.id]);
  if (throttled) return throttled;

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

  try {
    await assertCanConnectApp(user.id, provider);
  } catch (err) {
    if (err instanceof EntitlementError) {
      return Response.json({ error: err.message, code: err.code }, { status: err.status });
    }
    throw err;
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

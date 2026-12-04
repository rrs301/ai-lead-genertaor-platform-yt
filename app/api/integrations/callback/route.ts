import { NextResponse } from "next/server";
import { getDbUser } from "@/lib/businesses";
import { completePendingConnection, reconcileUserConnections } from "@/lib/integrations/composio";
import { INTEGRATION_PROVIDER_MAP, isIntegrationProvider } from "@/lib/integrations/providers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const providerParam = url.searchParams.get("provider");
  const statusParam = url.searchParams.get("status");
  const settingsUrl = new URL("/settings/integrations", url.origin);

  const user = await getDbUser();
  if (!user) {
    return NextResponse.redirect(new URL("/sign-in", url.origin));
  }

  const provider = isIntegrationProvider(providerParam) ? providerParam : undefined;
  const providerName = provider ? INTEGRATION_PROVIDER_MAP[provider].name : "Integration";

  if (statusParam === "failed" || url.searchParams.get("error")) {
    if (provider) await reconcileUserConnections(user.id, provider).catch(() => {});
    settingsUrl.searchParams.set("error", `Could not finish connecting ${providerName}.`);
    return NextResponse.redirect(settingsUrl);
  }

  try {
    if (provider) {
      const row = await completePendingConnection(user.id, provider);
      if (row?.status === "connected") {
        settingsUrl.searchParams.set("connected", provider);
      } else {
        settingsUrl.searchParams.set(
          "error",
          row?.lastError || `${providerName} authorization did not complete. Click Connect ${providerName} to try again.`,
        );
      }
    } else {
      await reconcileUserConnections(user.id);
    }
  } catch (err) {
    console.error("[integrations/callback] reconciliation failed:", err);
    settingsUrl.searchParams.set(
      "error",
      err instanceof Error ? err.message : "Could not verify the integration connection.",
    );
  }

  return NextResponse.redirect(settingsUrl);
}

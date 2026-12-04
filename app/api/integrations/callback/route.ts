import { NextResponse } from "next/server";
import { getDbUser } from "@/lib/businesses";
import { reconcileUserConnections } from "@/lib/integrations/composio";
import { isIntegrationProvider } from "@/lib/integrations/providers";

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
  if (statusParam === "failed" || url.searchParams.get("error")) {
    settingsUrl.searchParams.set("error", provider ? `Could not finish connecting ${provider}.` : "Connection cancelled.");
    return NextResponse.redirect(settingsUrl);
  }

  try {
    await reconcileUserConnections(user.id, provider);
    if (provider) settingsUrl.searchParams.set("connected", provider);
  } catch (err) {
    console.error("[integrations/callback] reconciliation failed:", err);
    settingsUrl.searchParams.set(
      "error",
      err instanceof Error ? err.message : "Could not verify the integration connection.",
    );
  }

  return NextResponse.redirect(settingsUrl);
}

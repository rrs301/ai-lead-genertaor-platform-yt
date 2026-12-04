import { redirect } from "next/navigation";
import { Plug } from "lucide-react";
import { IntegrationsSettings } from "@/components/app/integrations-settings";
import { PageHeader } from "@/components/app/page-placeholder";
import { getDbUser } from "@/lib/businesses";
import { getProviderReadiness, listUserIntegrations, reconcileUserConnections } from "@/lib/integrations/composio";
import { INTEGRATION_PROVIDER_MAP, isIntegrationProvider } from "@/lib/integrations/providers";
import { getPlan } from "@/lib/plans";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ connected?: string; error?: string }>;

export default async function IntegrationsSettingsPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await getDbUser();
  if (!user) redirect("/sign-in");

  const params = await searchParams;
  await reconcileUserConnections(user.id).catch((err) => {
    console.warn("[integrations] Reconcile on page load failed:", err);
  });
  const [integrations, readiness] = await Promise.all([
    listUserIntegrations(user.id),
    Promise.resolve(getProviderReadiness()),
  ]);

  let banner: { type: "success" | "error"; text: string } | null = null;
  if (params.error) {
    banner = { type: "error", text: params.error };
  } else if (params.connected && isIntegrationProvider(params.connected)) {
    banner = {
      type: "success",
      text: `${INTEGRATION_PROVIDER_MAP[params.connected].name} connected via Composio. Configure your destination below.`,
    };
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Integrations"
        description="Connect your CRM, spreadsheets, Slack channels, and Gmail drafts via Composio Managed OAuth."
      />
      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        <span className="h-px w-6 bg-primary/50" />
        <Plug className="size-3.5 text-primary" /> Connected tools
      </div>
      <IntegrationsSettings
        integrations={integrations}
        readiness={readiness}
        isPro={getPlan(user) === "pro"}
        banner={banner}
      />
    </div>
  );
}

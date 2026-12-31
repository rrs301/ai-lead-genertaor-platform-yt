import Link from "next/link";
import { redirect } from "next/navigation";
import { PauseCircle } from "lucide-react";
import { PageHeader, PageShell, Section } from "@/components/app/page-placeholder";
import { ConnectSocials, type ConnectionView } from "@/components/app/connect-socials";
import { buttonVariants } from "@/components/ui/button";
import { getDbUser } from "@/lib/businesses";
import { computersConfigured } from "@/lib/computer/client";
import { getComputerRow, listConnections } from "@/lib/computer/store";
import { DEEP_SEARCH_ENABLED } from "@/lib/plans-config";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function ConnectPage() {
  const user = await getDbUser();
  if (!user) redirect("/sign-in");

  if (!DEEP_SEARCH_ENABLED || !computersConfigured()) {
    return (
      <PageShell>
        <PageHeader
          title="Cloud browser search"
          description="Deep search and the cloud computer agent are coming soon."
        />
        <Section className="flex max-w-2xl flex-col items-start gap-4 p-6">
          <span className="grid size-10 place-items-center rounded-xl bg-secondary text-muted-foreground">
            <PauseCircle className="size-5" />
          </span>
          <div className="space-y-1.5">
            <h2 className="text-base font-semibold">Deep search is coming soon</h2>
            <p className="text-sm leading-6 text-muted-foreground">
              The cloud computer agent won&apos;t launch with Flowmuse — connecting social accounts for Deep search is coming later. Quick search already searches Reddit, Hacker News, Bluesky, GitHub, X, LinkedIn, Instagram, Facebook, and the wider web directly without social account logins. You can manage your active sources in Business &amp; targeting settings.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/dashboard" className={cn(buttonVariants())}>Back to dashboard</Link>
            <Link href="/settings/business" className={cn(buttonVariants({ variant: "outline" }))}>Configure sources</Link>
          </div>
        </Section>
      </PageShell>
    );
  }

  // Fast first paint from our DB; the client refreshes the live state from the server right away.
  const [row, connections] = await Promise.all([getComputerRow(user.id), listConnections(user.id)]);
  const initial: ConnectionView[] = connections.map((c: (typeof connections)[number]) => ({
    platform: c.platform,
    status: c.status,
    accountHandle: c.accountHandle,
    lastVerifiedAt: c.lastVerifiedAt?.toISOString() ?? null,
  }));

  return (
    <PageShell>
      <PageHeader title="Connect socials" description="Sign in to the platforms your agent should search during a Deep search." />
      <ConnectSocials configured={computersConfigured()} initialState={row?.state ?? null} initialConnections={initial} />
    </PageShell>
  );
}

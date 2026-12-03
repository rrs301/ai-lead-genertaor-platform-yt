import { BusinessOnboardingWizard } from "@/components/app/business-onboarding-wizard";
import { LeadDashboard } from "@/components/app/lead-dashboard";
import { PageShell } from "@/components/app/page-placeholder";
import { getBusinessSwitcherData, getDbUser } from "@/lib/businesses";
import { getDashboardData } from "@/lib/leads";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const dbUser = await getDbUser();
  const { businesses, activeId } = dbUser ? await getBusinessSwitcherData(dbUser.id) : { businesses: [], activeId: null };
  const active = businesses.find((b: (typeof businesses)[number]) => b.id === activeId);
  const firstName = dbUser?.name?.trim().split(/\s+/)[0] || dbUser?.email.split("@")[0] || "there";

  if (active) {
    const data = await getDashboardData(active.id);
    return <LeadDashboard business={{ id: active.id, name: active.name }} initial={data} firstName={firstName} />;
  }

  // First-time onboarding: dedicated multi-step wizard instead of empty placeholder tiles.
  return (
    <PageShell>
      <BusinessOnboardingWizard variant="page" firstName={firstName} />
    </PageShell>
  );
}

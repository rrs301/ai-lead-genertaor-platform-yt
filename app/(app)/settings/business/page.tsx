import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { businesses, db } from "@/db";
import { AddBusinessDialog } from "@/components/app/add-business-dialog";
import { BusinessSettingsForm } from "@/components/app/business-settings-form";
import { EmptyState, Section } from "@/components/app/page-placeholder";
import { SettingsHeader } from "@/components/app/settings-header";
import { getBusinessSwitcherData, getDbUser, toBusinessDetails } from "@/lib/businesses";
import { getWorkspaceOwnerId } from "@/lib/workspaces";

export const dynamic = "force-dynamic";

export default async function BusinessSettingsPage() {
  const user = await getDbUser();
  if (!user) redirect("/sign-in");

  const ownerId = await getWorkspaceOwnerId(user.id);
  const { activeId } = await getBusinessSwitcherData(user.id);
  const [business] = activeId
    ? await db
        .select()
        .from(businesses)
        .where(and(eq(businesses.id, activeId), eq(businesses.userId, ownerId)))
        .limit(1)
    : [];

  return (
    <div className="space-y-5">
      <SettingsHeader
        title="Business & targeting"
        description="Tune the profile, keywords, competitors, and buyer signals Flowmuse uses on future runs."
      >
        <AddBusinessDialog />
      </SettingsHeader>

      {business ? (
        <BusinessSettingsForm business={toBusinessDetails(business)} />
      ) : (
        <Section>
          <EmptyState message="Add a business first to edit its profile and targeting rules." />
        </Section>
      )}
    </div>
  );
}

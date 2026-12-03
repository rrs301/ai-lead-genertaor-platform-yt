import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { businesses, db } from "@/db";
import { AddBusinessDialog } from "@/components/app/add-business-dialog";
import { BusinessSettingsForm } from "@/components/app/business-settings-form";
import { EmptyState, Section } from "@/components/app/page-placeholder";
import { getBusinessSwitcherData, getDbUser, toBusinessDetails } from "@/lib/businesses";

export const dynamic = "force-dynamic";

export default async function BusinessSettingsPage() {
  const user = await getDbUser();
  if (!user) redirect("/sign-in");

  const { activeId } = await getBusinessSwitcherData(user.id);
  const [business] = activeId
    ? await db
        .select()
        .from(businesses)
        .where(and(eq(businesses.id, activeId), eq(businesses.userId, user.id)))
        .limit(1)
    : [];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.02em]">Business &amp; targeting</h1>
          <p className="mt-1.5 max-w-2xl text-[14.5px] leading-6 text-muted-foreground">
            Tune the profile, keywords, competitors, and buyer signals Flowmuse uses on future runs.
          </p>
        </div>
        <AddBusinessDialog />
      </header>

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

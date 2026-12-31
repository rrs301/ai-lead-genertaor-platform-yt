import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { PageHeader, PageShell, Section } from "@/components/app/page-placeholder";
import { ScheduleManager } from "@/components/app/schedule-manager";
import { Button } from "@/components/ui/button";
import { getBusinessSwitcherData, getDbUser } from "@/lib/businesses";
import { resolveUserEntitlements } from "@/lib/entitlements";
import { getWorkspaceOwnerId } from "@/lib/workspaces";
import { cloudhikeConfig } from "@/lib/jobs/runner";
import { listSchedules } from "@/lib/jobs/scheduler";
import { getUsage } from "@/lib/plans";

export default async function SchedulesPage() {
  const user = await getDbUser();
  const ownerId = user ? await getWorkspaceOwnerId(user.id) : null;
  const ent = ownerId ? await resolveUserEntitlements(ownerId) : null;

  if (!user || !ent || !ent.limits.features.recurringSchedules || ent.limits.maxActiveSchedules <= 0) {
    return (
      <PageShell>
        <PageHeader title="Schedules" />
        <Section className="flex max-w-xl flex-col items-start gap-3 p-6">
          <LockKeyhole className="size-5 text-primary" />
          <h2 className="font-medium">Recurring searches require Starter, Growth, or Agency</h2>
          <p className="text-sm text-muted-foreground">
            Starter includes 1 active weekly schedule. Growth includes up to 5 daily, weekday, or weekly schedules, and Agency includes up to 20.
          </p>
          <Button nativeButton={false} render={<Link href="/billing" />}>View plans</Button>
        </Section>
      </PageShell>
    );
  }

  const [schedules, { businesses, activeId }, usage] = await Promise.all([
    listSchedules(ownerId!),
    getBusinessSwitcherData(user.id),
    getUsage(ownerId!),
  ]);

  return (
    <PageShell>
      <ScheduleManager
        schedules={schedules}
        businesses={businesses}
        activeBusinessId={activeId}
        monthlyLimit={usage.monthlyLimit}
        creditsRemaining={usage.creditsRemaining}
        activeLimit={ent.limits.maxActiveSchedules}
        allowedFrequencies={[...ent.limits.allowedScheduleFrequencies]}
        localOnly={process.env.NODE_ENV !== "production" && !cloudhikeConfig()}
      />
    </PageShell>
  );
}

import { redirect } from "next/navigation";
import { Bell } from "lucide-react";
import { NotificationBell } from "@/components/app/notification-bell";
import { NotificationSettingsForm } from "@/components/app/notification-settings-form";
import { SettingsHeader } from "@/components/app/settings-header";
import { db, notificationPreferences } from "@/db";
import { getDbUser } from "@/lib/businesses";
import { getNotificationPreferences } from "@/lib/notifications";
import { isDigestSchedulerConfigured, isResendConfigured } from "@/lib/notification-settings";
import { resolveUserEntitlements } from "@/lib/entitlements";
import { getWorkspaceOwnerId } from "@/lib/workspaces";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export default async function NotificationSettingsPage() {
  const user = await getDbUser();
  if (!user) redirect("/sign-in");
  const [preferences, saved, ent] = await Promise.all([
    getNotificationPreferences(user.id),
    db.select({ userId: notificationPreferences.userId }).from(notificationPreferences).where(eq(notificationPreferences.userId, user.id)).limit(1),
    resolveUserEntitlements(await getWorkspaceOwnerId(user.id)),
  ]);
  return <div className="space-y-5">
    <SettingsHeader
      title="Notification preferences"
      description="Set the signal threshold, delivery channel, and cadence that work for you."
    >
      <NotificationBell />
    </SettingsHeader>
    <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground"><span className="h-px w-6 bg-primary/50" /><Bell className="size-3.5 text-primary" /> Your workspace</div>
    <NotificationSettingsForm
      preferences={preferences}
      hasSavedPreferences={saved.length > 0}
      resendReady={isResendConfigured()}
      schedulerReady={isDigestSchedulerConfigured()}
      isProduction={process.env.NODE_ENV === "production"}
      isPro={ent.limits.features.webhooks && !ent.paidFeaturesRestricted && !ent.suspended}
    />
  </div>;
}

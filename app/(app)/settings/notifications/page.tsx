import { redirect } from "next/navigation";
import { NotificationBell } from "@/components/app/notification-bell";
import { NotificationSettingsForm } from "@/components/app/notification-settings-form";
import { SettingsHeader } from "@/components/app/settings-header";
import { db, notificationPreferences } from "@/db";
import { getDbUser } from "@/lib/businesses";
import { getNotificationPreferences } from "@/lib/notifications";
import { isDigestSchedulerConfigured, isResendConfigured } from "@/lib/notification-settings";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export default async function NotificationSettingsPage() {
  const user = await getDbUser();
  if (!user) redirect("/sign-in");
  const [preferences, saved] = await Promise.all([
    getNotificationPreferences(user.id),
    db.select({ userId: notificationPreferences.userId }).from(notificationPreferences).where(eq(notificationPreferences.userId, user.id)).limit(1),
  ]);
  return <div className="space-y-5">
    <SettingsHeader
      title="Notification preferences"
      description="Set the signal threshold, delivery channel, and cadence that work for you."
    >
      <NotificationBell />
    </SettingsHeader>
    <NotificationSettingsForm
      preferences={preferences}
      hasSavedPreferences={saved.length > 0}
      resendReady={isResendConfigured()}
      schedulerReady={isDigestSchedulerConfigured()}
      isProduction={process.env.NODE_ENV === "production"}
    />
  </div>;
}

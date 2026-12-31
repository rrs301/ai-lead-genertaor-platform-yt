import { redirect } from "next/navigation";
import { Bell, Settings2 } from "lucide-react";
import Link from "next/link";
import { PageHeader, PageShell } from "@/components/app/page-placeholder";
import { NotificationList } from "@/components/app/notification-list";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getDbUser } from "@/lib/businesses";
import { getNotificationPreferences, listNotifications } from "@/lib/notifications";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const user = await getDbUser();
  if (!user) redirect("/sign-in");
  const [rows, preferences] = await Promise.all([listNotifications(user.id), getNotificationPreferences(user.id)]);
  return <PageShell>
    <PageHeader title="Notifications" description="A quiet, useful record of new signals, completed searches, and follow-ups.">
      <Link href="/settings/notifications" className={cn(buttonVariants({ variant: "outline" }))}><Settings2 /> Preferences</Link>
    </PageHeader>
    <div className="mx-auto max-w-4xl">
      <div className="mb-5 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground"><span className="h-px w-6 bg-primary/50" /><Bell className="size-3.5 text-primary" /> Signal activity</div>
      {!preferences.inAppEnabled && <div className="mb-4 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-4 py-3 text-sm text-muted-foreground">In-app alerts are paused. Email preferences can still be active. <Link href="/settings/notifications" className="font-medium text-foreground underline underline-offset-4">Change preferences</Link></div>}
      <NotificationList rows={rows} />
    </div>
  </PageShell>;
}

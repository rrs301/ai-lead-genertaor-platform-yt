import { redirect } from "next/navigation";
import { AdminWaitlistDashboard } from "@/components/app/admin/admin-waitlist-dashboard";
import { getDbUser } from "@/lib/businesses";
import { isAdminUser } from "@/lib/entitlements";

export const metadata = { title: "Launch waitlist | FlowMuse", robots: { index: false, follow: false } };

export default async function AdminWaitlistPage() {
  const user = await getDbUser();
  if (!user) redirect("/sign-in");
  if (!isAdminUser(user)) redirect("/dashboard");
  return <div className="mx-auto w-full max-w-6xl space-y-6 px-5 py-8 md:px-8"><AdminWaitlistDashboard /></div>;
}

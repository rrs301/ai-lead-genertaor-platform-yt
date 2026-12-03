import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/app/app-sidebar";
import { LeadRunProvider } from "@/components/app/lead-run-provider";
import { UserJotProvider } from "@/components/app/userjot-provider";
import { getUsage } from "@/lib/plans";
import { getCurrentUser } from "@/lib/auth";
import { faviconUrl, getBusinessSwitcherData, getDbUser } from "@/lib/businesses";
import { buildUserJotUser, userjotConfig } from "@/lib/userjot";

export const metadata: Metadata = {
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");

  const dbUser = await getDbUser();
  const [{ businesses, activeId }, usage] = dbUser
    ? await Promise.all([getBusinessSwitcherData(dbUser.id), getUsage(dbUser.id)])
    : [{ businesses: [], activeId: null }, null];
  const userjot = userjotConfig();
  const userjotUser = buildUserJotUser({
    id: dbUser?.id ?? user.id,
    email: user.email,
    name: dbUser?.name ?? user.name ?? null,
    avatar: dbUser?.image ?? null,
  });

  return (
    // The provider polls the active business's latest lead run and shows the floating status
    // card, so progress survives navigation between app pages.
    <LeadRunProvider businessId={activeId} initialUsage={usage}>
      <UserJotProvider projectId={userjot.projectId} user={userjotUser} />
      <div className="flex min-h-screen flex-col bg-background text-foreground md:flex-row">
        <AppSidebar
          user={{ name: user.name ?? null, email: user.email }}
          businesses={businesses.map((b: (typeof businesses)[number]) => ({
            id: b.id,
            name: b.name,
            website: b.website,
            favicon: faviconUrl(b.website),
          }))}
          activeBusinessId={activeId}
          feedback={{
            enabled: Boolean(userjot.projectId || userjot.boardUrl),
            boardUrl: userjot.boardUrl,
          }}
        />
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </LeadRunProvider>
  );
}

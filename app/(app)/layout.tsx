import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/app/app-sidebar";
import { LeadRunProvider } from "@/components/app/lead-run-provider";
import {
  FeedbackAutoPrompt,
  FeedbackRunPrompt,
  SentryFeedbackProvider,
} from "@/components/app/sentry-feedback";
import { getUsage } from "@/lib/plans";
import { getCurrentUser } from "@/lib/auth";
import { faviconUrl, getBusinessSwitcherData, getDbUser } from "@/lib/businesses";
import { getWorkspaceOwnerId } from "@/lib/workspaces";

export const metadata: Metadata = {
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Auth gate for the whole app folder. Every page added under app/(app) is
  // protected here by default, so no page has to check the session itself.
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");

  const dbUser = await getDbUser();
  const ownerId = dbUser ? await getWorkspaceOwnerId(dbUser.id) : null;
  const [{ businesses, activeId }, usage] = ownerId
    ? await Promise.all([getBusinessSwitcherData(dbUser!.id), getUsage(ownerId)])
    : [{ businesses: [], activeId: null }, null];
  // Sentry ships the feedback form; without a DSN there is nothing to open.
  const feedbackEnabled = Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN);

  return (
    // The provider polls the active business's latest lead run and shows the floating status
    // card, so progress survives navigation between app pages.
    <LeadRunProvider businessId={activeId} initialUsage={usage}>
      <SentryFeedbackProvider />
      <FeedbackAutoPrompt enabled={feedbackEnabled} />
      <FeedbackRunPrompt enabled={feedbackEnabled} />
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
          feedbackEnabled={feedbackEnabled}
        />
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </LeadRunProvider>
  );
}

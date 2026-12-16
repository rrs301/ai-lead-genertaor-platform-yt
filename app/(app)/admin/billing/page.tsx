import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq, ilike, sql } from "drizzle-orm";
import { PageHeader, PageShell, Section } from "@/components/app/page-placeholder";
import { AdminBillingDashboard } from "@/components/app/admin/admin-billing-dashboard";
import {
  adminAuditLogs,
  bachsWebhookEvents,
  creditBalances,
  db,
  paymentTransactions,
  topupPurchases,
  trials,
  users,
} from "@/db";
import { getAdminCostAnalytics } from "@/lib/billing/costs";
import { getLegacyProMigrationReport } from "@/lib/billing/migration";
import { getDbUser } from "@/lib/businesses";
import { isAdminUser } from "@/lib/entitlements";

export const dynamic = "force-dynamic";

export default async function AdminBillingPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const customerQuery = ((await searchParams).q ?? "").trim().slice(0, 120);
  const user = await getDbUser();
  if (!user) redirect("/sign-in");

  if (!isAdminUser(user)) {
    return (
      <PageShell>
        <PageHeader title="Admin billing" />
        <Section className="max-w-lg space-y-3 p-6">
          <h2 className="font-semibold">Administrator access required</h2>
          <p className="text-sm text-muted-foreground">
            You do not have permission to view billing operations or customer cost analytics.
          </p>
          <Link href="/billing" className="inline-block text-sm font-medium text-primary underline">
            Return to Billing
          </Link>
        </Section>
      </PageShell>
    );
  }

  const [
    analytics,
    legacyProReport,
    customerRows,
    paymentRows,
    webhookRows,
    auditRows,
    planDist,
    trialRows,
    topupRows,
  ] = await Promise.all([
    getAdminCostAnalytics(30),
    getLegacyProMigrationReport(),
    db
      .select({
        user: users,
        balance: creditBalances,
      })
      .from(users)
      .leftJoin(creditBalances, eq(creditBalances.userId, users.id))
      .where(customerQuery ? ilike(users.email, `%${customerQuery}%`) : undefined)
      .orderBy(desc(users.createdAt))
      .limit(100),
    db
      .select({
        tx: paymentTransactions,
        email: users.email,
      })
      .from(paymentTransactions)
      .leftJoin(users, eq(users.id, paymentTransactions.userId))
      .orderBy(desc(paymentTransactions.createdAt))
      .limit(40),
    db
      .select()
      .from(bachsWebhookEvents)
      .orderBy(desc(bachsWebhookEvents.receivedAt))
      .limit(40),
    db
      .select()
      .from(adminAuditLogs)
      .orderBy(desc(adminAuditLogs.createdAt))
      .limit(30),
    db
      .select({ plan: users.plan, count: sql<number>`count(*)::int` })
      .from(users)
      .groupBy(users.plan),
    db.select({ status: trials.status }).from(trials),
    db
      .select({ amountCents: topupPurchases.amountCents })
      .from(topupPurchases),
  ]);

  const churnedCount = customerRows.filter((r) =>
    ["canceled", "expired"].includes(r.user.subscriptionState)
  ).length;

  return (
    <PageShell>
      <PageHeader
        title="Admin billing & unit economics"
        description="Monitor variable AI/API search costs, gross margins, webhook reliability, failed payments, and auditable credit controls."
      >
        <Link href="/billing" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          Customer billing view
        </Link>
      </PageHeader>

      <form method="get" className="flex items-center gap-2">
        <input
          name="q"
          defaultValue={customerQuery}
          placeholder="Search customers by email"
          className="h-9 rounded-md border bg-background px-3 text-sm"
        />
        <button type="submit" className="h-9 rounded-md border px-3 text-sm">
          Search
        </button>
        {customerQuery ? (
          <Link href="/admin/billing" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
            Clear
          </Link>
        ) : null}
      </form>

      <AdminBillingDashboard
        analytics={analytics}
        metrics={{
          planDistribution: planDist,
          trialStats: {
            total: trialRows.length,
            active: trialRows.filter((t) => t.status === "active").length,
            converted: trialRows.filter((t) => t.status === "converted").length,
            expired: trialRows.filter((t) => t.status === "expired").length,
          },
          topupSummary: {
            count: topupRows.length,
            revenueCents: topupRows.reduce((s, t) => s + t.amountCents, 0),
          },
          churnedCount,
        }}
        customers={customerRows.map(({ user: u, balance }) => ({
          id: u.id,
          email: u.email,
          name: u.name,
          plan: u.plan,
          subscriptionState: u.subscriptionState,
          billingInterval: u.billingInterval,
          monthlyRemaining: balance?.monthlyCreditsRemaining ?? 0,
          monthlyLimit: balance?.monthlyCreditsLimit ?? 3,
          purchasedRemaining: balance?.purchasedCreditsRemaining ?? 0,
          trialRemaining: balance?.trialCreditsRemaining ?? 0,
          suspendedAt: u.suspendedAt?.toISOString() ?? null,
          bachsSubscriptionId: u.bachsSubscriptionId,
        }))}
        payments={paymentRows.map(({ tx, email }) => ({
          id: tx.id,
          userId: tx.userId,
          userEmail: email,
          kind: tx.kind,
          status: tx.status,
          amountCents: tx.amountCents,
          currency: tx.currency,
          failureMessage: tx.failureMessage,
          createdAt: tx.createdAt.toISOString(),
        }))}
        webhooks={webhookRows.map((w) => ({
          id: w.id,
          type: w.type,
          processingStatus: w.processingStatus,
          attempts: w.attempts,
          relatedUserId: w.relatedUserId,
          errorMessage: w.errorMessage,
          receivedAt: w.receivedAt.toISOString(),
        }))}
        legacyProReport={legacyProReport}
        auditLogs={auditRows.map((a) => ({
          id: a.id,
          action: a.action,
          reason: a.reason,
          targetUserId: a.targetUserId,
          createdAt: a.createdAt.toISOString(),
        }))}
      />
    </PageShell>
  );
}

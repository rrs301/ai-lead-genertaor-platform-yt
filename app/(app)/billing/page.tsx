import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader, PageShell } from "@/components/app/page-placeholder";
import { BillingConsole } from "@/components/app/billing/billing-console";
import {
  getAuthoritativePlanPrice,
  getAuthoritativeTopupPrice,
  getBachsProductIdForPlan,
  isBachsConfigured,
} from "@/lib/billing/bachs";
import { getUserBillingHistory } from "@/lib/billing/subscriptions";
import { describePaymentState, type PaymentState } from "@/lib/billing/payment-state";
import { getRecentCheckouts, OPEN_CHECKOUT_STATES } from "@/lib/billing/reconcile-pending";
import { getDbUser } from "@/lib/businesses";
import { isTrialEligible } from "@/lib/credits";
import { resolveUserEntitlements } from "@/lib/entitlements";
import { planToggleAllowed } from "@/lib/jobs/scheduler";
import { getUsage } from "@/lib/plans";
import { getWorkspaceContext } from "@/lib/workspaces";
import { TOPUP_PACKS } from "@/lib/plans-config";

export const dynamic = "force-dynamic";

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string; checkout_id?: string; checkoutId?: string }>;
}) {
  const user = await getDbUser();
  if (!user) redirect("/sign-in");
  const workspace = await getWorkspaceContext(user.id);
  if (!workspace.isOwner) return <PageShell><PageHeader title="Billing & usage" description="Billing is managed by the owner of the active workspace." /><div className="max-w-xl rounded-xl border bg-card p-5"><p className="text-sm text-muted-foreground">You’re using {workspace.workspace.name}. Ask its owner to manage the subscription, or switch to a workspace you own in Team settings.</p><Link href="/settings/team" className="mt-4 inline-block text-sm font-medium underline">Open Team settings</Link></div></PageShell>;

  const [
    params,
    ent,
    usage,
    trialEligible,
    history,
    starterM,
    starterY,
    growthM,
    growthY,
    agencyM,
    agencyY,
  ] = await Promise.all([
    searchParams,
    resolveUserEntitlements(user.id),
    getUsage(user.id),
    isTrialEligible(user.id),
    getUserBillingHistory(user.id),
    getAuthoritativePlanPrice("starter", "monthly"),
    getAuthoritativePlanPrice("starter", "yearly"),
    getAuthoritativePlanPrice("growth", "monthly"),
    getAuthoritativePlanPrice("growth", "yearly"),
    getAuthoritativePlanPrice("agency", "monthly"),
    getAuthoritativePlanPrice("agency", "yearly"),
  ]);

  // One live price per pack, read from the configured Bachs product. A pack
  // whose product is not configured yet is reported as unavailable rather than
  // shown at a price checkout cannot charge.
  const topupPacks = await Promise.all(
    TOPUP_PACKS.map(async (pack) => {
      const live = await getAuthoritativeTopupPrice(pack.slug);
      return {
        ...pack,
        priceCents: live.amountCents,
        configured: live.configured && isBachsConfigured(),
      };
    })
  );

  const checkoutBanner =
    params.checkout === "success" ? "success" : params.checkout === "cancelled" ? "cancelled" : null;
  // Bachs appends checkout_id to the success URL. Keep it so a refresh or a
  // later visit shows the same payment, not a blank page.
  const checkoutId = params.checkout_id ?? params.checkoutId ?? null;

  // Initial card state from our own records, so the first paint is correct.
  // The client then refreshes it from the provider through /api/billing/status.
  const recentCheckouts = await getRecentCheckouts(user.id, 10);
  const initialRow = checkoutId
    ? recentCheckouts.find((row) => row.bachsCheckoutId === checkoutId) ?? null
    : recentCheckouts.find((row) => OPEN_CHECKOUT_STATES.includes(row.status as PaymentState)) ?? null;
  const initialCheckout = initialRow
    ? {
        checkoutId: initialRow.bachsCheckoutId,
        status: initialRow.status,
        message: describePaymentState(initialRow.status as PaymentState),
        plan: initialRow.planSlug,
        cadence: initialRow.billingInterval,
        amountCents: initialRow.amountCents,
        currency: initialRow.currency,
        failureMessage: initialRow.failureMessage,
      }
    : null;

  return (
    <PageShell>
      <PageHeader
        title="Billing & usage"
        description="Manage your FlowMuse plan, monthly search credits, one-time top-ups, and payment history."
      >
        <Link href="/settings" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          Account settings
        </Link>
      </PageHeader>

      <BillingConsole
        usage={usage}
        subscription={{
          hasCustomer: Boolean(ent.bachsCustomerId),
          hasSubscription: Boolean(ent.bachsSubscriptionId),
          billingInterval: ent.billingInterval,
          periodStart: ent.currentPeriodStart?.toISOString() ?? null,
          periodEnd: ent.currentPeriodEnd?.toISOString() ?? null,
          cancelAtPeriodEnd: ent.cancelAtPeriodEnd,
          pastDueSince: ent.pastDueSince?.toISOString() ?? null,
          gracePeriodEndsAt: ent.gracePeriodEndsAt?.toISOString() ?? null,
        }}
        trialEligible={trialEligible}
        canTogglePlan={planToggleAllowed()}
        bachsConfigured={isBachsConfigured()}
        mobileMoneyEnabled={isBachsConfigured()}
        topupPacks={topupPacks}
        livePrices={{
          starter: {
            monthlyCents: starterM.amountCents,
            annualTotalCents: starterY.amountCents,
            currency: starterM.currency,
            configuredMonthly: Boolean(getBachsProductIdForPlan("starter", "monthly")),
            configuredYearly: Boolean(getBachsProductIdForPlan("starter", "yearly")),
          },
          growth: {
            monthlyCents: growthM.amountCents,
            annualTotalCents: growthY.amountCents,
            currency: growthM.currency,
            configuredMonthly: Boolean(getBachsProductIdForPlan("growth", "monthly")),
            configuredYearly: Boolean(getBachsProductIdForPlan("growth", "yearly")),
          },
          agency: {
            monthlyCents: agencyM.amountCents,
            annualTotalCents: agencyY.amountCents,
            currency: agencyM.currency,
            configuredMonthly: Boolean(getBachsProductIdForPlan("agency", "monthly")),
            configuredYearly: Boolean(getBachsProductIdForPlan("agency", "yearly")),
          },
        }}
        payments={history.payments.map((p) => ({
          id: p.id,
          kind: p.kind,
          status: p.status,
          amountCents: p.amountCents,
          currency: p.currency,
          billingReason: p.billingReason,
          failureMessage: p.failureMessage,
          invoiceId: p.bachsInvoiceId,
          createdAt: p.createdAt.toISOString(),
        }))}
        ledger={history.ledger.map((l) => ({
          id: l.id,
          bucket: l.bucket,
          entryType: l.entryType,
          amount: l.amount,
          balanceAfter: l.balanceAfter,
          reason: l.reason,
          createdAt: l.createdAt.toISOString(),
        }))}
        checkoutBanner={checkoutBanner}
        checkoutId={checkoutId}
        initialCheckout={initialCheckout}
      />
    </PageShell>
  );
}

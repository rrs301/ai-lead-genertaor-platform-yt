import Link from "next/link";
import { PageHeader, PageShell } from "@/components/app/page-placeholder";
import { PlanChangeForm } from "@/components/app/plan-change-form";
import { Badge } from "@/components/ui/badge";
import { BachsBillingActions } from "@/components/app/bachs-billing-actions";
import { CancelSubscriptionButton } from "@/components/app/cancel-subscription-button";
import { getDbUser } from "@/lib/businesses";
import { planToggleAllowed } from "@/lib/jobs/scheduler";
import { getPlan, getUsage, PLANS, PRO_PRICING } from "@/lib/plans";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

const statusLabel: Record<string, string> = {
  active: "Active",
  trialing: "In trial",
  past_due: "Payment overdue",
  canceled: "Cancelled",
  unpaid: "Unpaid",
  incomplete: "Incomplete",
};

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string }>;
}) {
  const params = await searchParams;
  const user = await getDbUser();
  const current = user ? getPlan(user) : null;
  const canChange = !!user && planToggleAllowed();
  const usage = user ? await getUsage(user.id) : null;
  const status = user?.bachsSubscriptionStatus ?? null;
  const subscribed = !!status && ["active", "trialing", "past_due"].includes(status);
  const periodEnd = user?.bachsCurrentPeriodEnd ? dateFormat.format(user.bachsCurrentPeriodEnd) : null;

  return (
    <PageShell>
      <PageHeader title="Plans" description="Compare daily search limits, business workspaces, and automatic scheduling.">
        <Link href="/settings" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          Account settings
        </Link>
      </PageHeader>
      {params.checkout === "success" && (
        <p role="status" className="rounded-lg border bg-muted/40 p-3 text-sm">
          Checkout complete. Pro activates when Bachs confirms your subscription; refresh this page in a moment.
        </p>
      )}
      {params.checkout === "cancelled" && (
        <p role="status" className="rounded-lg border bg-muted/40 p-3 text-sm">Checkout was cancelled. No subscription was started.</p>
      )}
      {subscribed && status === "past_due" && (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          Your last Pro payment could not be collected. Update your card in Manage billing to keep Pro access.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-xl border bg-card p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-medium">Your subscription</h2>
            <Badge variant={current === "pro" ? "default" : "secondary"}>
              {current ? PLANS[current].name : "No plan"} plan
            </Badge>
          </div>
          <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Billing status</dt>
              <dd>{subscribed ? statusLabel[status!] ?? status : "No Bachs subscription"}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">
                {user?.bachsCancelAtPeriodEnd ? "Access ends" : "Renews"}
              </dt>
              <dd>{subscribed ? periodEnd ?? "—" : "—"}</dd>
            </div>
          </dl>
          {subscribed && user?.bachsCancelAtPeriodEnd && (
            <p className="mt-4 rounded-lg border bg-muted/40 p-3 text-sm">
              Cancellation scheduled. Your subscription ends on {periodEnd ?? "the end of this billing period"}.
              You keep Pro until then, and can resume any time from Manage billing.
            </p>
          )}
          {current === "pro" && !subscribed && (
            <p className="mt-4 rounded-lg border bg-muted/40 p-3 text-sm">
              Pro is enabled on this account without an active Bachs subscription.
            </p>
          )}
          <div className="mt-5 space-y-3">
            {subscribed && !user?.bachsCancelAtPeriodEnd && (
              <CancelSubscriptionButton periodEndLabel={periodEnd} />
            )}
            {user?.bachsCustomerId ? (
              <BachsBillingActions showCheckout={false} showPortal />
            ) : (
              <p className="text-sm text-muted-foreground">
                Update your card or download invoices from Manage billing after your first upgrade.
              </p>
            )}
          </div>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-sm font-medium">Today&apos;s usage</h2>
          {usage ? (
            <>
              <p className="mt-3 text-2xl font-semibold tabular-nums">
                {usage.runsUsed}
                <span className="text-base font-normal text-muted-foreground"> / {usage.runsLimit} searches</span>
              </p>
              <progress
                aria-label="Daily searches used"
                max={usage.runsLimit}
                value={Math.min(usage.runsUsed, usage.runsLimit)}
                className="mt-3 block h-1.5 w-full overflow-hidden rounded-full bg-secondary [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-secondary [&::-webkit-progress-value]:bg-primary"
              />
              <p className="mt-3 text-xs text-muted-foreground">
                {usage.runsRemaining > 0
                  ? `${usage.runsRemaining} left. Resets at midnight UTC.`
                  : "Daily limit reached. Resets at midnight UTC."}
              </p>
            </>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">Sign in to see your usage.</p>
          )}
        </section>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {(["free", "pro"] as const).map((key) => {
          const plan = PLANS[key];
          return (
            <section key={key} className={cn("space-y-5 rounded-xl border bg-card p-5", current === key && "border-primary/60")}>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-semibold">{plan.name}</h2>
                  <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
                    {key === "free" ? "$0" : PRO_PRICING.monthly}
                    <span className="text-sm font-normal text-muted-foreground">/mo</span>
                    {key === "pro" && (
                      <span className="ml-2 text-xs font-normal text-muted-foreground">
                        ({PRO_PRICING.yearly}/mo billed yearly)
                      </span>
                    )}
                  </p>
                </div>
                {current === key && <Badge variant="secondary">Current plan</Badge>}
              </div>
              <dl className="space-y-2 divide-y text-sm">
                <div className="flex justify-between gap-3 pb-2">
                  <dt className="text-muted-foreground">Searches per day</dt><dd>{plan.runsPerDay}</dd>
                </div>
                <div className="flex justify-between gap-3 pb-2">
                  <dt className="text-muted-foreground">Leads per search</dt><dd>{plan.leadsPerRun ?? "Unlimited"}</dd>
                </div>
                <div className="flex justify-between gap-3 pb-2">
                  <dt className="text-muted-foreground">Businesses</dt><dd>Up to {plan.businessesLimit}</dd>
                </div>
                <div className="flex justify-between gap-3 pb-2">
                  <dt className="text-muted-foreground">Active schedules</dt><dd>{plan.activeSchedules || "Unavailable"}</dd>
                </div>
                <div className="flex justify-between gap-3 pb-2">
                  <dt className="text-muted-foreground">Slack / Discord / Webhooks</dt><dd>{key === "pro" ? "Included" : "Pro only"}</dd>
                </div>
              </dl>
              {current !== key && (canChange
                ? <PlanChangeForm plan={key} />
                : key === "pro" && user && <BachsBillingActions showCheckout showPortal={!!user.bachsCustomerId} />)}
              {key === "pro" && current === "pro" && user?.bachsCustomerId && (
                <BachsBillingActions showCheckout={false} showPortal />
              )}
            </section>
          );
        })}
      </div>
      <p className="text-sm text-muted-foreground">Daily limits reset at midnight UTC. Pro searches have a technical safety ceiling. Final checkout currency and taxes are confirmed before payment.</p>
    </PageShell>
  );
}

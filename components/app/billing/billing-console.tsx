"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  Copy,
  CreditCard,
  KeyRound,
  Minus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import { createApiKeyAction, revokeApiKeyAction } from "@/app/actions/api-keys";
import { BachsBillingActions } from "@/components/app/bachs-billing-actions";
import { CheckoutStatus } from "@/components/app/billing/checkout-status";
import { CancelSubscriptionButton } from "@/components/app/cancel-subscription-button";
import { PlanChangeForm } from "@/components/app/plan-change-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Usage } from "@/lib/plans";
import {
  DEEP_SEARCH_ENABLED,
  formatUsdCents,
  PLAN_CATALOG,
  PLAN_RANK,
  PUBLIC_PLAN_SLUGS,
  SUBSCRIPTION_STATE_LABELS,
  TOPUP_PACK,
  TRIAL_CONFIG,
  type BillingInterval,
  type PublicPlanSlug,
} from "@/lib/plans-config";
import { cn } from "@/lib/utils";

type PaymentRow = {
  id: string;
  kind: string;
  status: string;
  amountCents: number;
  currency: string;
  billingReason: string | null;
  failureMessage: string | null;
  createdAt: string;
};

type LedgerRow = {
  id: string;
  bucket: string;
  entryType: string;
  amount: number;
  balanceAfter: number;
  reason: string;
  createdAt: string;
};

type ApiKeyItem = {
  id: string;
  name: string;
  keyPrefix: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

type LivePlanPrice = {
  monthlyCents: number;
  annualTotalCents: number;
  currency: string;
  configuredMonthly: boolean;
  configuredYearly: boolean;
};

const dateFmt = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

function SectionHeader({
  icon: Icon,
  title,
  description,
  extra,
}: {
  icon: typeof CreditCard;
  title: string;
  description?: string;
  extra?: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3.5 px-5 py-4">
      <span className="mt-px grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-surface-raised text-muted-foreground">
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[14px] font-semibold tracking-[-0.01em]">{title}</h2>
          {extra}
        </div>
        {description && <p className="mt-1 text-[12.5px] leading-[1.55] text-muted-foreground">{description}</p>}
      </div>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2.5">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className="text-right text-[13px] font-medium tabular-nums">{value}</dd>
    </div>
  );
}

export function BillingConsole({
  usage,
  subscription,
  trialEligible,
  canTogglePlan,
  bachsConfigured,
  mobileMoneyEnabled,
  topupConfigured,
  topupPriceCents,
  livePrices,
  payments,
  ledger,
  apiKeys,
  checkoutBanner,
  checkoutId,
  initialCheckout,
  isAdmin,
}: {
  usage: Usage;
  subscription: {
    hasCustomer: boolean;
    hasSubscription: boolean;
    billingInterval: BillingInterval | null;
    periodStart: string | null;
    periodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    pastDueSince: string | null;
    gracePeriodEndsAt: string | null;
  };
  trialEligible: { eligible: boolean; reason?: string };
  canTogglePlan: boolean;
  bachsConfigured: boolean;
  mobileMoneyEnabled: boolean;
  topupConfigured: boolean;
  topupPriceCents: number;
  livePrices: Record<Exclude<PublicPlanSlug, "free">, LivePlanPrice>;
  payments: PaymentRow[];
  ledger: LedgerRow[];
  apiKeys: ApiKeyItem[];
  checkoutBanner: "success" | "cancelled" | null;
  checkoutId: string | null;
  initialCheckout: {
    checkoutId: string | null;
    status: string;
    message: string;
    plan: string | null;
    cadence: string | null;
    amountCents: number | null;
    currency: string;
    failureMessage: string | null;
  } | null;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [cadence, setCadence] = useState<BillingInterval>(subscription.billingInterval ?? "monthly");
  const [paymentMethod, setPaymentMethod] = useState<"card" | "mobile-money">("card");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [keyName, setKeyName] = useState("");
  const [newRawKey, setNewRawKey] = useState<string | null>(null);
  const [keyPending, startKeyTransition] = useTransition();

  const currentPlan = PLAN_CATALOG[usage.plan];
  const isPastDue = usage.subscriptionState === "past_due" || usage.subscriptionState === "payment_failed";
  const isTrialing = usage.subscriptionState === "trialing";
  // A mobile money plan is prepaid: no Bachs subscription, access ends at period end.
  const isPrepaid =
    usage.plan !== "free" &&
    !subscription.hasSubscription &&
    !isTrialing &&
    ["active", "canceling", "expired"].includes(usage.subscriptionState);
  const isPaidActive =
    (subscription.hasSubscription || isPrepaid) &&
    ["active", "trialing", "past_due", "payment_failed", "canceling"].includes(usage.subscriptionState);
  const periodEndLabel = subscription.periodEnd ? dateFmt.format(new Date(subscription.periodEnd)) : null;

  async function startTrial() {
    setNotice(null);
    setBusy("trial");
    try {
      const res = await fetch("/api/billing/trial", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not start trial.");
      setNotice({
        type: "success",
        text: `7-day Growth trial activated with ${TRIAL_CONFIG.totalCredits} trial credits.`,
      });
      router.refresh();
    } catch (err) {
      setNotice({ type: "error", text: err instanceof Error ? err.message : "Could not start trial." });
    } finally {
      setBusy(null);
    }
  }

  async function buyTopup() {
    setNotice(null);
    setBusy("topup");
    try {
      const res = await fetch("/api/billing/topup", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not start top-up checkout.");
      window.location.assign(data.checkoutUrl);
    } catch (err) {
      setNotice({ type: "error", text: err instanceof Error ? err.message : "Could not start top-up checkout." });
      setBusy(null);
    }
  }

  async function startMobileMoneyCheckout(plan: Exclude<PublicPlanSlug, "free">) {
    setNotice(null);
    setBusy(`mobile-money:${plan}`);
    try {
      const response = await fetch("/api/billing/mobile-money", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
        body: JSON.stringify({ plan, cadence }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not start mobile money checkout.");
      window.location.assign(result.checkoutUrl);
    } catch (cause) {
      setNotice({ type: "error", text: cause instanceof Error ? cause.message : "Could not start mobile money checkout." });
      setBusy(null);
    }
  }

  async function buyTopupWithMobileMoney() {
    setNotice(null);
    setBusy("topup-mobile");
    try {
      const res = await fetch("/api/billing/mobile-money", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
        body: JSON.stringify({ kind: "topup" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not start mobile money checkout.");
      window.location.assign(data.checkoutUrl);
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Could not start mobile money checkout.",
      });
      setBusy(null);
    }
  }

  async function reconcile() {
    setNotice(null);
    setBusy("reconcile");
    try {
      const res = await fetch("/api/billing/reconcile", { method: "POST" });
      const data = await res.json();
      setNotice({ type: res.ok ? "success" : "error", text: data.message || "Reconciliation completed." });
      router.refresh();
    } catch {
      setNotice({ type: "error", text: "Could not reach billing reconciliation." });
    } finally {
      setBusy(null);
    }
  }

  function handleCreateApiKey() {
    setNotice(null);
    setNewRawKey(null);
    startKeyTransition(async () => {
      const res = await createApiKeyAction(keyName || "Workspace API key");
      if ("error" in res && res.error) {
        setNotice({ type: "error", text: res.error });
        return;
      }
      if ("key" in res && res.key) {
        setNewRawKey(res.key.rawKey);
        setKeyName("");
        router.refresh();
      }
    });
  }

  function handleRevokeKey(id: string) {
    startKeyTransition(async () => {
      await revokeApiKeyAction(id);
      router.refresh();
    });
  }

  const currentPriceLabel =
    usage.plan === "free"
      ? "$0/mo"
      : isTrialing
        ? "$0 during 7-day trial"
        : subscription.billingInterval === "yearly"
          ? `${formatUsdCents(currentPlan.annualTotalCents)}/yr`
          : `${formatUsdCents(currentPlan.monthlyPriceCents)}/mo`;

  const monthlyPercent =
    usage.monthlyLimit > 0 ? Math.min(100, Math.round((usage.monthlyRemaining / usage.monthlyLimit) * 100)) : 0;

  return (
    <div className="space-y-5">
      {/* Checkout state, read from the provider through /api/billing/status */}
      <CheckoutStatus banner={checkoutBanner} checkoutId={checkoutId} initialCheckout={initialCheckout} />

      {isPastDue && (
        <div role="alert" className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-destructive/40 bg-destructive/[0.07] p-4 text-sm">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-destructive" />
            <div>
              <p className="font-semibold text-destructive">
                {usage.paidFeaturesRestricted
                  ? "Your subscription is past due and paid features are temporarily restricted."
                  : `Your payment didn't go through. Update your payment method to keep your ${currentPlan.name} subscription active.`}
              </p>
              <p className="mt-1 text-muted-foreground">
                Your existing leads, businesses, and saved schedules are safe.
                {subscription.gracePeriodEndsAt
                  ? ` Grace period ends on ${dateFmt.format(new Date(subscription.gracePeriodEndsAt))}.`
                  : ""}
              </p>
            </div>
          </div>
          {subscription.hasCustomer && <BachsBillingActions showCheckout={false} showPortal />}
        </div>
      )}

      {usage.suspended && (
        <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/[0.07] p-4 text-sm text-destructive">
          Your account is currently suspended. New searches and integrations are paused. Please contact support.
        </div>
      )}

      {isTrialing && usage.trialExpiresAt && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-primary/30 bg-primary/[0.06] p-4 text-sm">
          <div>
            <p className="font-semibold">7-day Growth trial active</p>
            <p className="mt-0.5 text-muted-foreground">
              {usage.trialRemaining} of {usage.trialGranted} trial credits remaining · Ends on{" "}
              {dateFmt.format(new Date(usage.trialExpiresAt))}. No automatic paid conversion.
            </p>
          </div>
          <Badge className="bg-primary text-primary-foreground">Trialing Growth</Badge>
        </div>
      )}

      {usage.subscriptionState === "expired" && (
        <div className="rounded-xl border border-border bg-card p-4 text-sm">
          <p className="font-medium">Your previous paid plan expired — your account is on Free</p>
          <p className="mt-1 text-muted-foreground">
            All of your businesses, leads, and historical data are preserved. Choose a plan below to restore higher credit limits and schedules.
          </p>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className={cn(
            "rounded-xl border px-4 py-3 text-sm",
            notice.type === "error"
              ? "border-destructive/30 bg-destructive/5 text-destructive"
              : "border-primary/30 bg-primary/[0.06] text-foreground"
          )}
        >
          {notice.text}
        </div>
      )}

      {/* Current subscription + credit balance */}
      <section className="overflow-hidden rounded-xl border border-border bg-card shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
          <div>
            <h2 className="text-[15px] font-semibold tracking-[-0.01em]">Current subscription</h2>
            <p className="mt-1 text-[12.5px] leading-[1.55] text-muted-foreground">
              Your plan, billing period and renewal details.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <Link
                href="/admin/billing"
                className="rounded-full border border-border px-3 py-1 text-xs font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
              >
                Admin billing
              </Link>
            )}
            <Badge variant={usage.plan === "free" ? "secondary" : "default"}>{currentPlan.name}</Badge>
            <Badge variant="outline">{SUBSCRIPTION_STATE_LABELS[usage.subscriptionState]}</Badge>
          </div>
        </div>

        <div className="grid border-t border-border lg:grid-cols-[minmax(0,1fr)_19rem] lg:divide-x lg:divide-border">
          <div className="px-5 py-4">
            <p className="text-[26px] leading-none font-semibold tracking-tight tabular-nums">{currentPriceLabel}</p>
            <dl className="mt-3 divide-y divide-border">
              <DetailRow label="Billing interval" value={<span className="capitalize">{subscription.billingInterval ?? "None"}</span>} />
              <DetailRow
                label="Current period"
                value={
                  subscription.periodStart && subscription.periodEnd
                    ? `${dateFmt.format(new Date(subscription.periodStart))} – ${dateFmt.format(new Date(subscription.periodEnd))}`
                    : `${dateFmt.format(new Date())} – ${dateFmt.format(new Date(usage.resetsAt))}`
                }
              />
              <DetailRow
                label={subscription.cancelAtPeriodEnd ? "Access ends" : "Next renewal"}
                value={isPaidActive ? periodEndLabel ?? "Pending confirmation" : "—"}
              />
            </dl>

            {subscription.cancelAtPeriodEnd && isPaidActive && (
              <p className="mt-3 rounded-lg border border-border bg-muted/40 px-3.5 py-3 text-[12.5px] leading-[1.55]">
                Cancellation scheduled for {periodEndLabel ?? "the end of your billing period"}. You keep {currentPlan.name} until then and will not be charged again. Manage pending changes in the Bachs Customer Portal.
              </p>
            )}

            {isPrepaid && (
              <p className="mt-3 rounded-lg border border-border bg-muted/40 px-3.5 py-3 text-[12.5px] leading-[1.55]">
                This plan was paid in advance with mobile money, so it does not renew on its own.
                {periodEndLabel ? ` Access ends on ${periodEndLabel}.` : ""} Pay again with mobile money below to renew.
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-border pt-4">
              {subscription.hasCustomer && <BachsBillingActions showCheckout={false} showPortal />}
              {isPaidActive && !subscription.cancelAtPeriodEnd && (
                <CancelSubscriptionButton periodEndLabel={periodEndLabel} planName={currentPlan.name} />
              )}
              {subscription.hasCustomer && (
                <Button variant="ghost" size="sm" onClick={reconcile} disabled={busy === "reconcile"} className="gap-1.5">
                  <RefreshCw className={cn("size-3.5", busy === "reconcile" && "animate-spin")} />
                  Sync with Bachs
                </Button>
              )}
              {trialEligible.eligible && (
                <Button onClick={startTrial} disabled={busy !== null} className="gap-1.5">
                  <Sparkles className="size-3.5" />
                  {busy === "trial" ? "Activating trial…" : "Start 7-day Growth trial (10 credits, no card)"}
                </Button>
              )}
            </div>
          </div>

          <div className="border-t border-border bg-muted/20 px-5 py-4 lg:border-t-0">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-[13px] font-semibold">Search credits</h3>
              <span className="text-[11px] tabular-nums text-muted-foreground">Quick 1 · Deep 3</span>
            </div>
            <p className="mt-1.5 text-[26px] leading-none font-semibold tracking-tight tabular-nums">
              {usage.creditsRemaining}
              <span className="ml-1.5 text-[13px] font-normal text-muted-foreground">total available</span>
            </p>

            <div className="mt-4">
              <div className="flex justify-between text-[12.5px]">
                <span className="text-muted-foreground">Monthly plan credits</span>
                <span className="font-medium tabular-nums">
                  {usage.monthlyRemaining} / {usage.monthlyLimit}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary" role="presentation">
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-300"
                  style={{ width: `${monthlyPercent}%` }}
                />
              </div>
              <p className="mt-1.5 text-[11px] text-muted-foreground">
                {usage.monthlyUsed} used this cycle · Resets {dateFmt.format(new Date(usage.resetsAt))}
              </p>
            </div>

            <dl className="mt-3 divide-y divide-border border-t border-border text-[12.5px]">
              {usage.trialGranted > 0 && (
                <DetailRow
                  label="Trial credits"
                  value={`${usage.trialRemaining} / ${usage.trialGranted}`}
                />
              )}
              <DetailRow label="Purchased top-up credits" value={usage.purchasedRemaining} />
            </dl>
            {usage.activeTopups.length > 0 ? (
              <ul className="mt-1 space-y-1 text-[11px] text-muted-foreground">
                {usage.activeTopups.map((t) => (
                  <li key={t.id} className="flex justify-between gap-3">
                    <span className="tabular-nums">
                      {t.creditsRemaining} of {t.creditsGranted} left
                    </span>
                    <span>Expires {dateFmt.format(new Date(t.expiresAt))}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-[11px] text-muted-foreground">
                Top-ups are used after monthly credits · 12-month expiry
              </p>
            )}

            <div className="mt-4 space-y-2 border-t border-border pt-4">
              <Button
                variant="outline"
                className="w-full gap-1.5"
                disabled={busy !== null || !topupConfigured}
                onClick={buyTopup}
              >
                <Zap className="size-3.5 text-primary" />
                {busy === "topup"
                  ? "Opening checkout…"
                  : `Buy ${TOPUP_PACK.credits} credits — ${formatUsdCents(topupPriceCents)}`}
              </Button>
              <p className="text-center text-[11px] text-muted-foreground">
                {topupConfigured
                  ? "One-time purchase. No recurring charges."
                  : "Top-ups aren't available right now."}
              </p>
              <Button
                variant="outline"
                className="w-full gap-1.5"
                disabled={busy !== null || !mobileMoneyEnabled}
                onClick={buyTopupWithMobileMoney}
              >
                <Smartphone className="size-3.5 text-primary" />
                {busy === "topup-mobile"
                  ? "Opening checkout…"
                  : `Buy ${TOPUP_PACK.credits} credits with mobile money`}
              </Button>
              <p className="text-center text-[11px] text-muted-foreground">
                {mobileMoneyEnabled
                  ? "One-time mobile money payment. No renewal."
                  : "Mobile money isn't available right now."}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Plans */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">Choose a plan</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Credits reset monthly. Annual plans are prepaid for 12 months and save 20%.
            </p>
          </div>
          <div className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 p-1 text-xs" role="group" aria-label="Billing period">
            {(["monthly", "yearly"] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={cadence === option}
                onClick={() => setCadence(option)}
                className={cn(
                  "rounded-full px-3.5 py-1.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                  cadence === option ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {option === "yearly" ? "Annual (20% off)" : "Monthly"}
              </button>
            ))}
          </div>
        </div>

        <div id="mobile-money" className="flex flex-col gap-4 rounded-xl border border-border bg-card px-5 py-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[13px] font-medium">How would you like to pay?</p>
            <p className="mt-0.5 text-[12px] leading-[1.5] text-muted-foreground">
              Card renews automatically. Mobile money prepays one period and never renews automatically.
            </p>
          </div>
          <div role="group" aria-label="Payment method" className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-muted/40 p-1 sm:w-[360px] sm:shrink-0">
            <button
              type="button"
              aria-pressed={paymentMethod === "card"}
              onClick={() => setPaymentMethod("card")}
              className={cn(
                "rounded-lg px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                paymentMethod === "card"
                  ? "bg-background font-medium text-foreground shadow-sm ring-1 ring-border"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <span className="block text-[13px]">Card</span>
              <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">Automatic renewal</span>
            </button>
            <button
              type="button"
              aria-pressed={paymentMethod === "mobile-money"}
              onClick={() => setPaymentMethod("mobile-money")}
              className={cn(
                "rounded-lg px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                paymentMethod === "mobile-money"
                  ? "bg-background font-medium text-foreground shadow-sm ring-1 ring-border"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <span className="block text-[13px]">Mobile money</span>
              <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">Prepaid · no renewal</span>
            </button>
          </div>
        </div>

        {!mobileMoneyEnabled && paymentMethod === "mobile-money" && (
          <p role="status" className="text-sm text-muted-foreground">Mobile money checkout is temporarily unavailable. Choose card or try again later.</p>
        )}
        {paymentMethod === "mobile-money" && subscription.hasSubscription && isPaidActive && (
          <p role="status" className="text-sm text-muted-foreground">Your card subscription is still active. End it before starting a prepaid mobile money plan.</p>
        )}

        <div className="grid items-stretch gap-4 md:grid-cols-2 xl:grid-cols-4">
          {PUBLIC_PLAN_SLUGS.map((slug) => {
            const def = PLAN_CATALOG[slug];
            const isCurrent = usage.plan === slug && !isTrialing;
            const canRenewPrepaid = paymentMethod === "mobile-money" && isPrepaid && isCurrent;
            const isFree = slug === "free";
            const live = !isFree ? livePrices[slug] : null;
            const monthlyCents = live?.monthlyCents ?? def.monthlyPriceCents;
            const annualTotalCents = live?.annualTotalCents ?? def.annualTotalCents;
            const displayMonthly = isFree
              ? "$0"
              : cadence === "monthly"
                ? formatUsdCents(monthlyCents)
                : formatUsdCents(Math.round(annualTotalCents / 12));

            const isUpgrade = PLAN_RANK[slug] > PLAN_RANK[usage.plan];
            const isIntervalSwitch =
              usage.plan === slug &&
              isPaidActive &&
              subscription.billingInterval !== null &&
              subscription.billingInterval !== cadence;
            const isDowngrade = PLAN_RANK[slug] < PLAN_RANK[usage.plan] && !isFree;
            const productConfigured = isFree
              ? true
              : cadence === "monthly"
                ? Boolean(live?.configuredMonthly)
                : Boolean(live?.configuredYearly);

            const deepIncluded = DEEP_SEARCH_ENABLED && def.features.deepSearch;
            const schedulesLabel =
              def.maxActiveSchedules === 0
                ? "No recurring schedules"
                : slug === "starter"
                  ? "1 weekly schedule"
                  : `Up to ${def.maxActiveSchedules} active schedules`;
            const bullets: { text: string; included: boolean }[] = [
              { text: `${def.monthlyCredits} search credits per month`, included: true },
              { text: `Up to ${def.maxLeadsPerSearch} leads per search`, included: true },
              {
                text: `${def.maxBusinesses} ${def.maxBusinesses === 1 ? "business" : "businesses"} · ${def.maxSeats} ${def.maxSeats === 1 ? "user seat" : "user seats"}`,
                included: true,
              },
              { text: schedulesLabel, included: def.maxActiveSchedules > 0 },
              {
                text: DEEP_SEARCH_ENABLED
                  ? deepIncluded
                    ? "Deep search (3 credits per run)"
                    : "Deep search not included"
                  : "Deep search — coming soon",
                included: deepIncluded,
              },
            ];

            return (
              <div
                key={slug}
                className={cn(
                  "flex flex-col rounded-xl border border-border bg-card p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]",
                  isCurrent && "border-primary/60 ring-1 ring-primary/30",
                  slug === "growth" && !isCurrent && "border-border-strong"
                )}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[17px] font-semibold tracking-[-0.01em]">{def.name}</h3>
                  {slug === "growth" && (
                    <span className="rounded-full bg-primary px-2 py-0.5 text-[10.5px] font-semibold text-primary-foreground">
                      Most popular
                    </span>
                  )}
                  {isCurrent && (
                    <Badge className="ml-auto bg-primary text-primary-foreground">Current plan</Badge>
                  )}
                </div>
                <p className="mt-1 text-[12.5px] leading-[1.5] text-muted-foreground">{def.tagline}</p>

                <p className="mt-4 text-[28px] leading-none font-semibold tracking-tight tabular-nums">
                  {displayMonthly}
                  <span className="text-[13px] font-normal text-muted-foreground">/mo</span>
                </p>
                {!isFree && cadence === "yearly" && (
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    {formatUsdCents(annualTotalCents)}/yr prepaid
                  </p>
                )}

                <ul className="mt-5 flex-1 space-y-2.5 border-t border-border pt-4 text-[12.5px]">
                  {bullets.map((bullet) => (
                    <li key={bullet.text} className="flex items-start gap-2">
                      {bullet.included ? (
                        <Check aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-primary" />
                      ) : (
                        <Minus aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/60" />
                      )}
                      <span className={bullet.included ? "text-foreground/90" : "text-muted-foreground"}>{bullet.text}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-5 space-y-2">
                  {canTogglePlan && !isCurrent && paymentMethod === "card" && <PlanChangeForm plan={slug} />}

                  {!isFree && (!isCurrent || isIntervalSwitch || canRenewPrepaid) && (
                    bachsConfigured && (paymentMethod === "mobile-money" ? mobileMoneyEnabled : productConfigured) ? (
                      isDowngrade && isPaidActive && paymentMethod === "card" ? (
                        <p className="rounded-lg border border-border bg-muted/40 p-2.5 text-[11px] leading-4 text-muted-foreground">
                          Bachs does not support automated mid-cycle downgrades via API. Schedule cancellation at period end above, then select {def.name} after your period ends.
                        </p>
                      ) : paymentMethod === "card" ? (
                        <BachsBillingActions
                          plan={slug}
                          cadence={cadence}
                          checkoutLabel={
                            isIntervalSwitch
                              ? `Switch to ${cadence}`
                              : isUpgrade || isTrialing
                                ? `Upgrade to ${def.name}`
                                : `Subscribe to ${def.name}`
                          }
                          showCheckout
                          showPortal={false}
                          highlight={slug === "growth"}
                          fullWidth
                        />
                      ) : (
                        <Button
                          className="w-full"
                          variant={slug === "growth" ? "default" : "outline"}
                          disabled={!mobileMoneyEnabled || busy !== null || (subscription.hasSubscription && isPaidActive)}
                          onClick={() => startMobileMoneyCheckout(slug)}
                        >
                          {busy === `mobile-money:${slug}` ? "Opening checkout…" : `Pay with mobile money`}
                        </Button>
                      )
                    ) : (
                      <p className="text-[11px] leading-4 text-muted-foreground">
                        Checkout for {def.name} isn&apos;t available right now.
                      </p>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* API access */}
      <section className="overflow-hidden rounded-xl border border-border bg-card shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
        <SectionHeader
          icon={KeyRound}
          title="API access"
          description="Query qualified leads programmatically via GET /api/v1/leads with a Bearer token."
          extra={<Badge variant="outline">Growth &amp; Agency</Badge>}
        />
        <div className="border-t border-border px-5 py-4">
          {usage.features.apiAccess && !usage.paidFeaturesRestricted ? (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Input
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  placeholder="Key label (e.g. CRM Sync)"
                  className="h-10 max-w-xs"
                />
                <Button disabled={keyPending} onClick={handleCreateApiKey}>
                  {keyPending ? "Generating…" : "Generate API key"}
                </Button>
              </div>

              {newRawKey && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/40 bg-primary/[0.07] p-3 text-xs">
                  <div>
                    <p className="font-semibold">Copy your API key now — it won&apos;t be shown again:</p>
                    <code className="mt-1 block font-mono text-foreground">{newRawKey}</code>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void navigator.clipboard.writeText(newRawKey)}
                    className="gap-1.5"
                  >
                    <Copy className="size-3.5" />
                    Copy
                  </Button>
                </div>
              )}

              {apiKeys.length > 0 && (
                <ul className="divide-y divide-border rounded-xl border border-border text-[12.5px]">
                  {apiKeys.map((k) => (
                    <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {k.name}
                          <span className="ml-2 font-mono text-muted-foreground">{k.keyPrefix}…</span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          Created {dateFmt.format(new Date(k.createdAt))}
                          {k.lastUsedAt ? ` · Last used ${dateFmt.format(new Date(k.lastUsedAt))}` : ""}
                          {k.revokedAt ? " · Revoked" : ""}
                        </p>
                      </div>
                      {!k.revokedAt && (
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          disabled={keyPending}
                          onClick={() => handleRevokeKey(k.id)}
                          className="text-destructive hover:text-destructive"
                          aria-label={`Revoke ${k.name}`}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <p className="text-[13px] leading-[1.55] text-muted-foreground">
              Upgrade to Growth or Agency to generate API keys and read leads via REST API.
            </p>
          )}
        </div>
      </section>

      {/* Payment history & credit activity */}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
          <SectionHeader icon={CreditCard} title="Payment history" />
          <div className="border-t border-border px-5 py-4">
            {payments.length === 0 ? (
              <p className="text-[13px] leading-[1.55] text-muted-foreground">
                No payments recorded yet. Receipts and invoices for paid plans and top-ups appear here and in the Bachs Customer Portal.
              </p>
            ) : (
              <ul className="divide-y divide-border text-[13px]">
                {payments.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="truncate font-medium capitalize">
                        {p.kind} · <span className="tabular-nums">{formatUsdCents(p.amountCents, { showZeroDecimals: false })} {p.currency}</span>
                      </p>
                      <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
                        {dateFmt.format(new Date(p.createdAt))}
                        {p.failureMessage ? ` · ${p.failureMessage}` : ""}
                      </p>
                    </div>
                    <Badge
                      variant={
                        p.status === "succeeded"
                          ? "default"
                          : p.status === "failed" || p.status === "disputed"
                            ? "destructive"
                            : "secondary"
                      }
                      className="shrink-0 capitalize"
                    >
                      {p.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
          <SectionHeader icon={ShieldCheck} title="Credit activity" />
          <div className="border-t border-border px-5 py-4">
            {ledger.length === 0 ? (
              <p className="text-[13px] leading-[1.55] text-muted-foreground">
                Credit grants, search reservations, refunds, and top-ups are recorded here.
              </p>
            ) : (
              <ul className="divide-y divide-border text-[13px]">
                {ledger.map((entry) => (
                  <li key={entry.id} className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{entry.reason}</p>
                      <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                        {dateFmt.format(new Date(entry.createdAt))} · {entry.bucket} · Balance after:{" "}
                        <span className="tabular-nums">{entry.balanceAfter}</span>
                      </p>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 text-[13px] font-semibold tabular-nums",
                        entry.amount > 0 ? "text-primary" : "text-muted-foreground"
                      )}
                    >
                      {entry.amount > 0 ? `+${entry.amount}` : entry.amount}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

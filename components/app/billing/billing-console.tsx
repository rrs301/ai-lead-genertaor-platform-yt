"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Copy,
  CreditCard,
  KeyRound,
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

  return (
    <div className="space-y-6">
      {/* Checkout state, read from the provider through /api/billing/status */}
      <CheckoutStatus banner={checkoutBanner} checkoutId={checkoutId} initialCheckout={initialCheckout} />

      {isPastDue && (
        <div role="alert" className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-destructive/50 bg-destructive/10 p-4 text-sm">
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
        <div role="alert" className="rounded-xl border border-destructive/50 bg-destructive/10 p-4 text-sm text-destructive">
          Your account is currently suspended. New searches and integrations are paused. Please contact support.
        </div>
      )}

      {isTrialing && usage.trialExpiresAt && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#C3F432]/40 bg-[#C3F432]/[0.08] p-4 text-sm">
          <div>
            <p className="font-semibold">7-day Growth trial active</p>
            <p className="mt-0.5 text-muted-foreground">
              {usage.trialRemaining} of {usage.trialGranted} trial credits remaining · Ends on{" "}
              {dateFmt.format(new Date(usage.trialExpiresAt))}. No automatic paid conversion.
            </p>
          </div>
          <Badge className="bg-[#C3F432] text-black">Trialing Growth</Badge>
        </div>
      )}

      {usage.subscriptionState === "expired" && (
        <div className="rounded-xl border bg-muted/40 p-4 text-sm">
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
              ? "border-destructive/40 bg-destructive/5 text-destructive"
              : "border-[#C3F432]/40 bg-[#C3F432]/10 text-foreground"
          )}
        >
          {notice.text}
        </div>
      )}

      {/* Top Row: Current Subscription + Credit Balances */}
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-2xl border bg-card p-6 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">Current subscription</h2>
              <p className="text-xs text-muted-foreground">
                Verified server-side from your Bachs billing account and entitlement ledger
              </p>
            </div>
            <div className="flex items-center gap-2">
              {isAdmin && (
                <Link
                  href="/admin/billing"
                  className="rounded-full border border-border px-3 py-1 text-xs font-medium hover:bg-muted"
                >
                  Admin billing
                </Link>
              )}
              <Badge variant={usage.plan === "free" ? "secondary" : "default"}>
                {currentPlan.name}
              </Badge>
              <Badge variant="outline">
                {SUBSCRIPTION_STATE_LABELS[usage.subscriptionState]}
              </Badge>
            </div>
          </div>

          <dl className="mt-5 grid gap-x-8 gap-y-3 border-t pt-4 text-sm sm:grid-cols-2">
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Billing interval</dt>
              <dd className="font-medium capitalize">{subscription.billingInterval ?? "None"}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Current price</dt>
              <dd className="font-mono font-medium">{currentPriceLabel}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Current period</dt>
              <dd>
                {subscription.periodStart && subscription.periodEnd
                  ? `${dateFmt.format(new Date(subscription.periodStart))} – ${dateFmt.format(new Date(subscription.periodEnd))}`
                  : `${dateFmt.format(new Date())} – ${dateFmt.format(new Date(usage.resetsAt))}`}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">
                {subscription.cancelAtPeriodEnd ? "Access ends" : "Next renewal"}
              </dt>
              <dd>{isPaidActive ? periodEndLabel ?? "Pending confirmation" : "—"}</dd>
            </div>
          </dl>

          {subscription.cancelAtPeriodEnd && isPaidActive && (
            <p className="mt-4 rounded-xl border bg-muted/40 p-3.5 text-sm">
              Cancellation scheduled for {periodEndLabel ?? "the end of your billing period"}. You keep {currentPlan.name} until then and will not be charged again. Manage pending changes in the Bachs Customer Portal.
            </p>
          )}

          {isPrepaid && (
            <p className="mt-4 rounded-xl border bg-muted/40 p-3.5 text-sm">
              This plan was paid in advance with mobile money, so it does not renew on its own.
              {periodEndLabel ? ` Access ends on ${periodEndLabel}.` : ""} Pay again with mobile
              money below to renew.
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-3 border-t pt-4">
            {subscription.hasCustomer && (
              <BachsBillingActions showCheckout={false} showPortal />
            )}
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
              <Button
                onClick={startTrial}
                disabled={busy !== null}
                className="gap-1.5 bg-[#C3F432] text-black hover:bg-[#b5e628]"
              >
                <Sparkles className="size-3.5" />
                {busy === "trial" ? "Activating trial…" : "Start 7-day Growth trial (10 credits, no card)"}
              </Button>
            )}
          </div>
        </section>

        {/* Credit Balance Breakdown */}
        <section className="flex flex-col justify-between rounded-2xl border bg-card p-6">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Search credits</h2>
              <span className="font-mono text-xs text-muted-foreground">Quick 1 · Deep 3</span>
            </div>
            <p className="mt-3 text-3xl font-semibold tracking-tight tabular-nums">
              {usage.creditsRemaining}
              <span className="ml-1.5 text-sm font-normal text-muted-foreground">total available</span>
            </p>

            <div className="mt-4 space-y-3 border-t pt-4 text-sm">
              <div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Monthly plan credits</span>
                  <span className="font-mono font-medium tabular-nums">
                    {usage.monthlyRemaining} / {usage.monthlyLimit}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
                  <div
                    className="h-full rounded-full bg-[#C3F432] transition-[width] duration-300"
                    style={{
                      width: `${Math.min(100, Math.round((usage.monthlyRemaining / Math.max(1, usage.monthlyLimit)) * 100))}%`,
                    }}
                  />
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {usage.monthlyUsed} used this cycle · Resets {dateFmt.format(new Date(usage.resetsAt))}
                </p>
              </div>

              {usage.trialGranted > 0 && (
                <div className="flex justify-between border-t pt-2.5">
                  <span className="text-muted-foreground">Trial credits</span>
                  <span className="font-mono font-medium tabular-nums">
                    {usage.trialRemaining} / {usage.trialGranted}
                  </span>
                </div>
              )}

              <div className="border-t pt-2.5">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Purchased top-up credits</span>
                  <span className="font-mono font-medium tabular-nums">{usage.purchasedRemaining}</span>
                </div>
                {usage.activeTopups.length > 0 ? (
                  <ul className="mt-1.5 space-y-1 text-[11px] text-muted-foreground">
                    {usage.activeTopups.map((t) => (
                      <li key={t.id} className="flex justify-between">
                        <span>{t.creditsRemaining} of {t.creditsGranted} left</span>
                        <span>Expires {dateFmt.format(new Date(t.expiresAt))}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Consumed after monthly credits · 12-month expiry
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="mt-5 border-t pt-4">
            <Button
              variant="outline"
              className="w-full gap-1.5"
              disabled={busy !== null || !topupConfigured}
              onClick={buyTopup}
            >
              <Zap className="size-3.5 text-[#C3F432]" />
              {busy === "topup"
                ? "Opening checkout…"
                : `Buy ${TOPUP_PACK.credits} credits — ${formatUsdCents(topupPriceCents)}`}
            </Button>
            <p className="mt-1.5 text-center text-[11px] text-muted-foreground">
              {topupConfigured
                ? "One-time purchase. No recurring charges."
                : "Configure BACHS_TOPUP_5_PRODUCT_ID to enable top-ups."}
            </p>
            <Button
              variant="outline"
              className="mt-2 w-full gap-1.5"
              disabled={busy !== null || !mobileMoneyEnabled}
              onClick={buyTopupWithMobileMoney}
            >
              <Smartphone className="size-3.5 text-[#C3F432]" />
              {busy === "topup-mobile"
                ? "Opening checkout…"
                : `Buy ${TOPUP_PACK.credits} credits with mobile money`}
            </Button>
            <p className="mt-1.5 text-center text-[11px] text-muted-foreground">
              {mobileMoneyEnabled
                ? "One-time mobile money payment. No renewal."
                : "Add the Bachs API key to enable mobile money."}
            </p>
          </div>
        </section>
      </div>

      {/* Plans Grid */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">Choose a plan</p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight">More room for your pipeline</h2>
            <p className="text-sm text-muted-foreground">
              Credits reset monthly. Annual plans are prepaid for 12 months and save 20%.
            </p>
          </div>
          <div className="inline-flex items-center gap-1 rounded-full border bg-card p-1 text-xs">
            {(["monthly", "yearly"] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setCadence(option)}
                className={cn(
                  "rounded-full px-3.5 py-1.5 font-medium transition-colors",
                  cadence === option ? "bg-[#C3F432] text-black" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {option === "yearly" ? "Annual (20% off)" : "Monthly"}
              </button>
            ))}
          </div>
        </div>

        <div id="mobile-money" className="flex flex-col gap-3 border-y py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium">How would you like to pay?</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Card renews automatically. Mobile money prepays one period and never renews automatically.
            </p>
          </div>
          <div role="group" aria-label="Payment method" className="grid grid-cols-2 gap-1 rounded-xl border bg-muted/40 p-1 sm:w-[360px]">
            <button type="button" aria-pressed={paymentMethod === "card"} onClick={() => setPaymentMethod("card")}
              className={cn("rounded-lg px-3 py-2.5 text-left text-sm transition-colors", paymentMethod === "card" ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
              <span className="block">Card</span><span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">Automatic renewal</span>
            </button>
            <button type="button" aria-pressed={paymentMethod === "mobile-money"} onClick={() => setPaymentMethod("mobile-money")}
              className={cn("rounded-lg px-3 py-2.5 text-left text-sm transition-colors", paymentMethod === "mobile-money" ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
              <span className="block">Mobile money</span><span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">Prepaid · no renewal</span>
            </button>
          </div>
        </div>

        {!mobileMoneyEnabled && paymentMethod === "mobile-money" && (
          <p role="status" className="text-sm text-muted-foreground">Mobile money checkout is temporarily unavailable. Choose card or try again later.</p>
        )}
        {paymentMethod === "mobile-money" && subscription.hasSubscription && isPaidActive && (
          <p role="status" className="text-sm text-muted-foreground">Your card subscription is still active. End it before starting a prepaid mobile money plan.</p>
        )}

        <div className="grid gap-x-6 gap-y-8 md:grid-cols-2 xl:grid-cols-4">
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

            return (
              <div
                key={slug}
                className={cn("relative flex flex-col border-t pt-5", isCurrent && "border-[#C3F432]", slug === "growth" && !isCurrent && "border-primary/50")}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-semibold">{def.name}</h3>
                    <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums">
                      {displayMonthly}
                      <span className="text-xs font-normal text-muted-foreground">/mo</span>
                    </p>
                    {!isFree && cadence === "yearly" && (
                      <p className="text-[11px] text-muted-foreground">
                        {formatUsdCents(annualTotalCents)}/yr prepaid
                      </p>
                    )}
                  </div>
                  {isCurrent && <Badge className="bg-[#C3F432] text-black">Current</Badge>}
                </div>

                <dl className="mt-5 flex-1 space-y-2.5 border-t pt-4 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">Monthly credits</dt>
                    <dd className="font-mono font-medium">{def.monthlyCredits}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">Leads / search</dt>
                    <dd className="font-mono font-medium">Up to {def.maxLeadsPerSearch}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">Businesses / seats</dt>
                    <dd className="font-mono font-medium">
                      {def.maxBusinesses} / {def.maxSeats}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">Active schedules</dt>
                    <dd className="font-mono font-medium">
                      {def.maxActiveSchedules === 0
                        ? "None"
                        : slug === "starter"
                          ? "1 weekly"
                          : `Up to ${def.maxActiveSchedules}`}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">Deep search {DEEP_SEARCH_ENABLED ? "(3 credits)" : ""}</dt>
                    <dd className="font-mono font-medium">
                      {!DEEP_SEARCH_ENABLED ? "Coming Soon" : def.features.deepSearch ? "Included" : "No"}
                    </dd>
                  </div>
                </dl>

                <div className="mt-5 space-y-2">
                  {canTogglePlan && !isCurrent && paymentMethod === "card" && <PlanChangeForm plan={slug} />}

                  {!isFree && (!isCurrent || isIntervalSwitch || canRenewPrepaid) && (
                    bachsConfigured && (paymentMethod === "mobile-money" ? mobileMoneyEnabled : productConfigured) ? (
                      isDowngrade && isPaidActive && paymentMethod === "card" ? (
                        <p className="rounded-lg border bg-muted/40 p-2.5 text-[11px] leading-4 text-muted-foreground">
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
                        />
                      ) : (
                        <Button
                          className={slug === "growth" ? "w-full bg-[#C3F432] text-black hover:bg-[#b5e628]" : "w-full"}
                          variant={slug === "growth" ? "default" : "outline"}
                          disabled={!mobileMoneyEnabled || busy !== null || (subscription.hasSubscription && isPaidActive)}
                          onClick={() => startMobileMoneyCheckout(slug)}
                        >
                          {busy === `mobile-money:${slug}` ? "Opening checkout…" : `Pay with mobile money`}
                        </Button>
                      )
                    ) : (
                      <p className="text-[11px] text-muted-foreground">
                        Configure Bachs product ID for {def.name} ({cadence}) to enable checkout.
                      </p>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* API Access Keys (Growth & Agency) */}
      <section className="rounded-2xl border bg-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <KeyRound className="size-4 text-brand-ink dark:text-[#C3F432]" />
              <h2 className="text-base font-semibold">API Access</h2>
              <Badge variant="outline">Growth &amp; Agency</Badge>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Query qualified leads programmatically via <code className="rounded bg-muted px-1 py-0.5">GET /api/v1/leads</code> with a Bearer token.
            </p>
          </div>
        </div>

        {usage.features.apiAccess && !usage.paidFeaturesRestricted ? (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap gap-2">
              <Input
                value={keyName}
                onChange={(e) => setKeyName(e.target.value)}
                placeholder="Key label (e.g. CRM Sync)"
                className="max-w-xs"
              />
              <Button size="sm" disabled={keyPending} onClick={handleCreateApiKey}>
                {keyPending ? "Generating…" : "Generate API key"}
              </Button>
            </div>

            {newRawKey && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#C3F432]/50 bg-[#C3F432]/10 p-3 text-xs">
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
              <ul className="divide-y rounded-xl border text-xs">
                {apiKeys.map((k) => (
                  <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                    <div>
                      <p className="font-medium">
                        {k.name}{" "}
                        <span className="ml-2 font-mono text-muted-foreground">{k.keyPrefix}…</span>
                      </p>
                      <p className="text-muted-foreground">
                        Created {dateFmt.format(new Date(k.createdAt))}
                        {k.lastUsedAt ? ` · Last used ${dateFmt.format(new Date(k.lastUsedAt))}` : ""}
                        {k.revokedAt ? " · Revoked" : ""}
                      </p>
                    </div>
                    {!k.revokedAt && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={keyPending}
                        onClick={() => handleRevokeKey(k.id)}
                        className="text-destructive hover:text-destructive"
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
          <p className="mt-3 text-xs text-muted-foreground">
            Upgrade to Growth or Agency to generate API keys and read leads via REST API.
          </p>
        )}
      </section>

      {/* Credit Ledger & Payment History */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border bg-card p-6">
          <div className="flex items-center gap-2">
            <CreditCard className="size-4 text-muted-foreground" />
            <h2 className="text-base font-semibold">Payment history</h2>
          </div>
          {payments.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">
              No payments recorded yet. Receipts and invoices for paid plans and top-ups appear here and in the Bachs Customer Portal.
            </p>
          ) : (
            <ul className="mt-4 divide-y text-sm">
              {payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div>
                    <p className="font-medium capitalize">
                      {p.kind} · {formatUsdCents(p.amountCents, { showZeroDecimals: false })} {p.currency}
                    </p>
                    <p className="text-xs text-muted-foreground">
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
                    className="capitalize"
                  >
                    {p.status}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border bg-card p-6">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-muted-foreground" />
            <h2 className="text-base font-semibold">Credit activity ledger</h2>
          </div>
          {ledger.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">
              Credit grants, search reservations, refunds, and top-ups are recorded here.
            </p>
          ) : (
            <ul className="mt-4 divide-y text-sm">
              {ledger.map((entry) => (
                <li key={entry.id} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{entry.reason}</p>
                    <p className="text-xs text-muted-foreground">
                      {dateFmt.format(new Date(entry.createdAt))} · {entry.bucket} · Balance after: {entry.balanceAfter}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 font-mono text-xs font-semibold tabular-nums",
                      entry.amount > 0 ? "text-emerald-600 dark:text-[#C3F432]" : "text-muted-foreground"
                    )}
                  >
                    {entry.amount > 0 ? `+${entry.amount}` : entry.amount}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
